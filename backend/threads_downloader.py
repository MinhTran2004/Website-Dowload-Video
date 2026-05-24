"""
Threads.net video downloader using Playwright.
Extracts video URL from a Threads post page by rendering JavaScript.
"""
import asyncio
import json
import os
import re
import sys
from playwright.async_api import async_playwright


async def extract_page_data(post_url):
    """Use Playwright to get video URL and metadata from a Threads post."""
    post_url = re.sub(r'threads\.com/', 'threads.net/', post_url, flags=re.I)
    # Strip /media suffix and any query params after it, then strip remaining query params
    post_url = re.sub(r'/media(\?.*)?$', '', post_url)
    post_url = re.sub(r'\?.*$', '', post_url)  # remove all query params

    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(
            user_agent='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            viewport={'width': 1920, 'height': 1080},
        )
        page = await context.new_page()
        page.set_default_timeout(30000)

        try:
            await page.goto(post_url, wait_until='domcontentloaded', timeout=30000)
            # Don't wait for networkidle - Threads pages keep loading indefinitely
            await asyncio.sleep(3)

            # Check if redirected to login page
            if 'login' in page.url.lower() or 'error=' in page.url:
                await browser.close()
                return {'error': 'Login required', 'login_required': True,
                        'detail': 'This Threads post requires login. Try a public post or log in to Instagram first.'}

            data = await page.evaluate('''
                () => {
                    const videos = document.querySelectorAll('video');
                    const videoSrc = videos.length > 0 ? (videos[0].currentSrc || videos[0].src) : null;
                    const videoPoster = videos.length > 0 ? (videos[0].poster || null) : null;

                    const metaTitle = document.querySelector('meta[property="og:title"]');
                    const metaImage = document.querySelector('meta[property="og:image"]');
                    const metaDesc = document.querySelector('meta[property="og:description"]');

                    let imgUrl = videoPoster || (metaImage ? metaImage.content : '');
                    let title = metaTitle ? metaTitle.content : (metaDesc ? metaDesc.content : '');
                    let author = '';
                    let postText = '';

                    const headerLinks = document.querySelectorAll('header a[href*="/@"]');
                    if (headerLinks.length > 0) {
                        const h = headerLinks[0].getAttribute('href') || '';
                        const m = h.match(/@([^/?]+)/);
                        if (m) author = m[1];
                    }
                    if (!author) {
                        const allLinks = document.querySelectorAll('a[href*="/@"]');
                        if (allLinks.length > 0) {
                            const h = allLinks[0].getAttribute('href') || '';
                            const m = h.match(/@([^/?]+)/);
                            if (m) author = m[1];
                        }
                    }

                    const article = document.querySelector('article');
                    if (article) {
                        const spans = article.querySelectorAll('span');
                        for (const s of spans) {
                            if (s.textContent && s.textContent.trim().length > 20) {
                                postText = s.textContent.trim().substring(0, 200);
                                break;
                            }
                        }
                    }

                    if (postText && (title === 'Threads' || title.includes('Log in') || title === author || !title)) {
                        title = postText;
                    }

                    return { videoSrc, title, imgUrl, author };
                }
            ''')

            video_src = data.get('videoSrc')

            # Try to grab first frame from video using ffmpeg (more useful than og:image profile pic)
            img_url = ''
            if video_src and video_src.startswith('http'):
                import subprocess, base64, shutil
                ffmpeg = shutil.which('ffmpeg') or os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ffmpeg.exe')
                try:
                    r = subprocess.run([ffmpeg, '-ss', '0.5', '-i', video_src, '-vframes', '1', '-f', 'image2pipe', '-', '-y'],
                                       capture_output=True, timeout=15)
                    if r.returncode == 0 and len(r.stdout) > 100:
                        img_url = 'data:image/jpeg;base64,' + base64.b64encode(r.stdout).decode()
                except:
                    pass

            # Fallback to og:image from page
            if not img_url:
                img_url = (data.get('imgUrl') or '').strip()

            page_data = {
                'title': (data.get('title') or 'Threads Video').strip(),
                'thumbnail': img_url,
                'author': (data.get('author') or '').strip(),
            }

        except Exception as e:
            await browser.close()
            return {'error': f'Page load failed: {str(e)}'}

        await browser.close()

        if video_src and video_src.startswith('http'):
            page_data['video_url'] = video_src
            return page_data
        return {'error': 'Could not extract video URL'}


async def cmd_info(url):
    result = await extract_page_data(url)
    if 'error' in result:
        print(json.dumps({'error': result['error']}))
        return

    output = {
        'title': result.get('title', 'Threads Video'),
        'duration': 0,
        'thumbnail': result.get('thumbnail', ''),
        'author': result.get('author', ''),
        'formats': [
            {'itag': 'original', 'quality': 'Original',
             'hasAudio': True, 'hasVideo': True, 'ext': 'mp4', 'size': None},
            {'itag': 'audio_only', 'quality': 'Audio Only (MP3)',
             'hasAudio': True, 'hasVideo': False, 'ext': 'mp3', 'size': None},
        ],
    }
    print(json.dumps(output, ensure_ascii=False))


async def cmd_download(url, output_path):
    result = await extract_page_data(url)
    if 'error' in result:
        print(json.dumps({'error': result['error']}))
        return

    video_url = result['video_url']
    import requests as req
    os.makedirs(os.path.dirname(output_path), exist_ok=True)

    is_audio = output_path.lower().endswith('.mp3')

    if is_audio:
        temp_path = output_path.replace('.mp3', '_temp.mp4')

        r = req.get(video_url, stream=True, timeout=120,
                    headers={'User-Agent': 'Mozilla/5.0', 'Referer': 'https://www.threads.net/'})
        total = int(r.headers.get('content-length', 0))
        downloaded = 0

        with open(temp_path, 'wb') as f:
            for chunk in r.iter_content(chunk_size=8192):
                if chunk:
                    f.write(chunk)
                    downloaded += len(chunk)
                    if total:
                        percent = int(downloaded * 100 / total)
                        print(json.dumps({'progress': percent // 2}), flush=True)

        # Convert to MP3 using ffmpeg
        import subprocess
        script_dir = os.path.dirname(os.path.abspath(__file__))
        ffmpeg_paths = [
            os.path.join(script_dir, 'ffmpeg.exe'),
            r'C:\ffmpeg\bin\ffmpeg.exe',
            r'C:\Program Files\ffmpeg\bin\ffmpeg.exe',
        ]
        ffmpeg = None
        for p in ffmpeg_paths:
            if os.path.exists(p):
                ffmpeg = p
                break
        ffmpeg = ffmpeg or 'ffmpeg'

        try:
            subprocess.run([ffmpeg, '-i', temp_path, '-vn', '-acodec', 'libmp3lame', '-q:a', '2', output_path],
                           capture_output=True, timeout=120)
            print(json.dumps({'progress': 100}), flush=True)
        except Exception as e:
            print(json.dumps({'error': f'Audio conversion failed: {str(e)}'}))
            return
        finally:
            if os.path.exists(temp_path):
                os.remove(temp_path)

        size = os.path.getsize(output_path)
        print(json.dumps({'success': True, 'path': output_path, 'size': size}))
    else:
        r = req.get(video_url, stream=True, timeout=120,
                    headers={'User-Agent': 'Mozilla/5.0', 'Referer': 'https://www.threads.net/'})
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
        print(json.dumps({'error': 'Usage: python threads_downloader.py info|download <url> [output_path]'}))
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
