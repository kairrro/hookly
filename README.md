# Hookly Studio

A local app for making AI UGC video ads. One user, no accounts.

## Run

Needs Node 22.17 or newer, ffmpeg for audio and video, and Cloudflare's tunnel tool for AI videos that follow the voiceover:

```powershell
winget install Gyan.FFmpeg
```

```powershell
winget install Cloudflare.cloudflared
```

```powershell
npm install
npm run dev
```

Open http://localhost:5173

Caption timing (Whisper) runs on this laptop in Node, with no Python. Its model (about 130 MB, from huggingface.co) downloads into `data/models` the first time it is used.

## Making a video

1. Pick a person.
2. Write a script, or let the script model offer three. One sentence per line; the first line is the hook that opens the ad.
3. Pick Product or AI video for the shots (the buttons at the top set them all), and for AI videos pick the model, check the prompt and add your pictures and videos. The shots themselves are folded away under one line; **Show shots** opens them, and they open by themselves if one fails.
4. Press **Make video** at the bottom. It shows the price of everything still missing and waits for you to confirm, then writes the spoken version, voices it, makes the clips and puts the video together. A step that would cost more than shown stops and asks again.

The **Voice** section is optional: check or rewrite the spoken version, or play the takes and pick others.

## Shots

**Product** shots move across a real product photo, free.

**AI video** shots are paid clips of your person. One video model is picked for all of them. The list is every OpenRouter video model that has a price and can start from a person's photo, loaded live from OpenRouter. Under **Your files** you add the pictures and videos you want in the clip. Under **Show shots** you can write what happens in each shot; left empty, the person looks at the lens and talks casually. **Redo** there makes a new clip of that shot only, which is the cheap way to fix one bad clip. **Make video** at the bottom makes every shot that is not ready, so the one video in step 4 is all you have to look at.

The prompt sent with every AI video is the **Prompt** box in the AI video panel of step 3 (the same text is in **Settings**, under AI clips). It is JSON by default, and for each shot the app fills in `{person}`, `{product}`, `{action}`, `{line}`, `{seconds}` and `{voice}`. Plain text works too. What you write in a shot's own **Shot prompt** box goes where `{action}` is. If a shot's own box holds a whole prompt in braces, `{ ... }`, that shot uses it on its own instead of the shared one. A change applies to the clips you make next, never to ones you already have.

What a model gets depends on the model:

- **Lips follow your voiceover** (Wan 3.0, Seedance, Hailuo 3, the HeyGen avatars): the person's face images, the product photo, your pictures and videos, and that line of the voiceover. They are numbered Image 1, Image 2 and Video 1 in the prompt; the number shows under each file in **Your files**. HeyGen takes one picture and one video at most.
- **Everything else**: the person's face as the first frame of the clip. These models cannot hear the voiceover, so the lips will not match the words.

## Captions

In the **Video** step, the preview shows the video with its captions as it will be exported: the same libass drawing, on the same shots and sound.

- Turn the captions on or off, for each ad.
- Change any caption's words, or clear it to hide it.
- Pick the font, look, size and position; these apply to all videos.
- Add fonts in **Settings** (.ttf or .otf), or copy them into `data/fonts`.

Text changes show in the preview at once and reach the download when you press **Update video**. Changing text costs nothing.

## Voice

Any OpenRouter speech model, Gemini 3.8 Flash TTS by default (Settings). Each request sends the person's description and style instruction, such as "man in his mid-40s, warm, slightly raspy" and "casual, filming a quick selfie video for friends". OpenRouter has no tool for designing a new voice, so the description steers the chosen built-in voice.

**Make it spoken** (on by default) has the script model rewrite the script the way people talk. It is flagged, and Make video stops for you to check it, if a number or the product name changed.

**Takes.** Each line gets three takes; the first is used unless you pick another. Every take is trimmed, long pauses are cut to about 0.6 s, and it gets a light high-pass, gentle compression and a very quiet small-room echo, at -16 LUFS.

A person's voice lives on the person: pick it, describe it and press **Test voice** on the person's page. On the Create page you can pick another voice for one ad, right under the person.

## Paid calls

Everything is free except what is paid with your OpenRouter credits (key in Settings): script writing, including the spoken version (unless you pick Ollama), voices, AI videos, and the pictures made on the Images page. Each shows its cost and waits for you to confirm, and the monthly limit in Settings blocks it once reached.

**AI videos.** A clip that follows the voiceover is made for the picked take of its line; picking another take means a new clip. Any clip is made again when its prompt, face, product photo, files or model change, or when its shot grows longer than the clip. A finished clip is kept and reused. If the app stops while one is being made, press Retry to collect it without paying again. Wan 3.0 is the default and the only model checked so far; the others come from OpenRouter's own model list and have not been tried here. The HeyGen models need a much larger OpenRouter balance than the rest, likely $30 or more for Turbo and $60 or more for Avatar 6. Wan 3.0 has charged $0.30 for every clip so far (2, 3 and 4 s long), against a listed $0.10 a second; the app quotes 1.5 times the listed price per second, a safe upper limit, and records whatever is actually charged. Wan 3.0 also hands your voice back 0.28 s late, with the lips following it, and the video plays your voice from the start of the shot. So when a clip's sound is clearly your voice, shifted, the app measures the shift and cuts that much off the start of the clip, which puts the lips back on the voice. This is free, and it happens each time a clip is fitted into its shot. A video you add is counted in the price by its length, since some models bill for it.

To make an AI video, the app sends the face images, the product photo, your files, the prompt and, for models that follow the voiceover, that part of the voiceover to OpenRouter and the model's provider. Pictures travel inside the request. OpenRouter only takes audio and video from a web address, so while a clip that uses either is made, they are offered at a random, temporary Cloudflare quick tunnel link, served by a small local server that hands out nothing else. Keep the app running until the clip finishes. Cloudflare provides these links for testing and development, with no uptime guarantee. A clip with only pictures puts nothing on the web.

**Face images.** Upload 2 to 4 of the same person. A person has one description, used for the video and the voice.

**Images.** On the Images page, attach up to 4 pictures, pick one of four models, write a prompt and press Generate. The button shows the price (for GPT Image and Nano Banana, the most it should cost).

## Data

Everything is stored in `data/` in this folder: the SQLite database (including the OpenRouter API key), product photos in `data/brands/<id>/`, face images in `data/people/<id>/`, voice takes, voiceovers, shot clips, AI videos, the files you add, previews and videos in `data/ads/<id>/`, added fonts in `data/fonts/`, voice test samples in `data/voice-test/`, and music in `data/music/` (or the folder set in Settings). Back up that folder to back up the app.

The app has no login. Do not run it with `--host` or expose the port to a network.
