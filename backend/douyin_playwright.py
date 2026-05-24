"""
Douyin/TikTok downloader using Playwright.
Returns JSON with video info or error.

Usage:
  python douyin_playwright.py info <url>
  python douyin_playwright.py download <url> <output_path>
"""

import asyncio
import json
import os
import sys
import re
import time
from playwright.async_api import async_playwright

COOKIE_CACHE = os.path.join(os.path.dirname(__file__), '..', 'uploads', 'douyin_cookies.json')


def resolve_short_url(url):
    """Resolve short URL to final URL using requests."""
    import requests
    try:
        r = requests.get(url, allow_redirects=True, timeout=15,
                         headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'})
        return r.url
    except:
        return url


async def get_page_data(url):
    """Use Playwright to get video data from Douyin/TikTok page."""
    platform = None
    if re.search(r'douyin\.com|iesdouyin\.com', url, re.I):
        platform = 'douyin'
    elif re.search(r'tiktok\.com', url, re.I):
        platform = 'tiktok'
    if not platform:
        return {'error': 'Unsupported platform'}

    # First resolve short URLs outside Playwright to avoid redirect timeouts
    resolved_url = resolve_short_url(url)
    if resolved_url and resolved_url != url:
        url = resolved_url

    # Extract video ID for verification
    video_id = None
    for p in [r'/video/(\d+)', r'aweme_id=(\d+)', r'(\d{17,19})']:
        m = re.search(p, url)
        if m:
            video_id = m.group(1)
            break

    # Normalize iesdouyin.com URLs to douyin.com/video/{id} for proper API interception
    if 'iesdouyin.com' in url and video_id:
        url = f'https://www.douyin.com/video/{video_id}'

    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(
            user_agent='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
            locale='zh-CN',
            viewport={'width': 1920, 'height': 1080},
        )
        page = await context.new_page()
        page.set_default_timeout(60000)

        detail_response = None
        video_src = None

        async def handle_response(response):
            nonlocal detail_response
            if 'aweme/v1/web/aweme/detail' not in response.url:
                return
            if video_id and video_id not in response.url:
                return
            try:
                body = await response.body()
                if body and len(body) > 500:
                    text = body.decode('utf-8', errors='replace')
                    detail_response = {'url': response.url, 'body': text}
            except:
                pass

        page.on('response', handle_response)

        # Get cookies from main page
        try:
            await page.goto(f'https://www.{platform}.com/', wait_until='domcontentloaded', timeout=30000)
            await asyncio.sleep(2)
        except:
            pass

        # Reset detail_response after homepage (homepage may trigger detail API for unrelated videos)
        detail_response = None

        # Navigate to video page using resolved URL
        try:
            await page.goto(url, wait_until='commit', timeout=30000)
            await page.wait_for_load_state('domcontentloaded', timeout=30000)
            await asyncio.sleep(5)

            video_src = await page.evaluate('''
                () => {
                    const v = document.querySelector('video');
                    if (!v) return null;
                    return v.currentSrc || v.src || null;
                }
            ''')
        except Exception:
            pass

        cookies = await context.cookies()
        cookie_dict = {c['name']: c['value'] for c in cookies}
        os.makedirs(os.path.dirname(COOKIE_CACHE), exist_ok=True)
        with open(COOKIE_CACHE, 'w') as f:
            json.dump(cookie_dict, f)

        await browser.close()

        result = {
            'platform': platform,
            'video_src': video_src,
            'video_id': video_id,
            'cookies': list(cookie_dict.keys()),
        }

        if detail_response and detail_response.get('body'):
            try:
                data = json.loads(detail_response['body'])
                detail = data.get('aweme_detail') or data.get('item_info', {}).get('item_struct', [{}])[0]
                if detail:
                    result['detail'] = parse_douyin_detail(detail)
            except json.JSONDecodeError:
                result['api_error'] = 'Failed to parse API response'

        # Fallback: if no API detail but we have video_src from a real CDN, use it
        if 'detail' not in result and video_src and not video_src.startswith('blob'):
            result['detail'] = {
                'title': f'{platform.title()} Video {video_id or "unknown"}',
                'duration': 0,
                'thumbnail': '',
                'author': '',
                'formats': [
                    {'itag': 'original', 'quality': 'Original',
                     'hasAudio': True, 'hasVideo': True, 'ext': 'mp4'},
                    {'itag': 'audio_only', 'quality': 'Audio Only (MP3)',
                     'hasAudio': True, 'hasVideo': False, 'ext': 'mp3'},
                ],
                '_cdn_url': video_src,
            }

        return result


def parse_douyin_detail(detail):
    """Parse Douyin API response detail section."""
    video = detail.get('video', {})
    play_addr = video.get('play_addr', {})
    play_api = video.get('play_api', {})

    cdns = []
    if play_addr.get('url_list'):
        cdns.extend(play_addr['url_list'])
    if play_api.get('url_list'):
        cdns.extend(play_api['url_list'])

    cdn_urls = []
    for u in cdns:
        if u:
            u = re.sub(r'^(https?:)?//', 'https://', u)
            u = re.sub(r'playwm\b', 'play', u)
            cdn_urls.append(u)

    title = detail.get('desc', '')
    duration = int((video.get('duration') or 0) / 1000)
    thumbnail = (video.get('cover') or {}).get('url_list', [''])[0] or ''
    author = (detail.get('author') or {}).get('nickname', '')
    data_size = (play_addr or {}).get('data_size')

    formats = [
        {'itag': 'original', 'quality': 'Original (Watermark-Free)',
         'hasAudio': True, 'hasVideo': True, 'ext': 'mp4', 'size': data_size},
    ]
    if len(cdn_urls) > 1:
        formats.append({'itag': 'standard', 'quality': 'Standard',
                        'hasAudio': True, 'hasVideo': True, 'ext': 'mp4'})
    formats.append({'itag': 'audio_only', 'quality': 'Audio Only (MP3)',
                    'hasAudio': True, 'hasVideo': False, 'ext': 'mp3'})

    return {
        'title': title,
        'duration': duration,
        'thumbnail': thumbnail,
        'author': author,
        'formats': formats,
        '_cdn_url': cdn_urls[0] if cdn_urls else None,
    }


async def cmd_info(url):
    """Get video info."""
    result = await get_page_data(url)
    if 'detail' in result:
        detail = result['detail']
        output = {k: v for k, v in detail.items() if not k.startswith('_')}
    else:
        output = {'error': result.get('error') or 'Could not extract video data'}
    print(json.dumps(output, ensure_ascii=False))


async def cmd_download(url, output_path):
    """Download video from CDN."""
    result = await get_page_data(url)
    if 'error' in result:
        print(json.dumps({'error': result['error']}))
        return

    cdn_url = result.get('detail', {}).get('_cdn_url')
    if not cdn_url:
        # Fallback: try direct download from video_src
        video_src = result.get('video_src')
        if video_src and video_src.startswith('http'):
            cdn_url = video_src
        else:
            print(json.dumps({'error': 'No CDN URL available'}))
            return

    import requests as req
    os.makedirs(os.path.dirname(output_path), exist_ok=True)

    r = req.get(cdn_url, stream=True, timeout=120,
                headers={'User-Agent': 'Mozilla/5.0', 'Referer': 'https://www.douyin.com/'})
    total = int(r.headers.get('content-length', 0))
    downloaded = 0

    with open(output_path, 'wb') as f:
        for chunk in r.iter_content(chunk_size=8192):
            if chunk:
                f.write(chunk)
                downloaded += len(chunk)
                if total:
                    percent = int(downloaded * 100 / total)
                    print(json.dumps({'progress': percent}), flush=True)

    print(json.dumps({'success': True, 'path': output_path, 'size': downloaded}))


async def main():
    if len(sys.argv) < 3:
        print(json.dumps({'error': 'Usage: python douyin_playwright.py info|download <url> [output_path]'}))
        return

    command = sys.argv[1]
    url = sys.argv[2]

    if command == 'info':
        await cmd_info(url)
    elif command == 'download':
        output_path = sys.argv[3] if len(sys.argv) > 3 else 'output.mp4'
        await cmd_download(url, output_path)
    else:
        print(json.dumps({'error': f'Unknown command: {command}'}))


if __name__ == '__main__':
    asyncio.run(main())
