# Naturva (web prototype)

Student-built Arkansas outdoor health education prototype. It does not diagnose conditions, identify the cause of a skin reaction, or decide whether anyone needs medical care. All medical content is draft and has not been clinically reviewed. No image model is used, so photos are never analyzed and no accuracy rate exists.

## Use it

Open the site link or scan the QR code. On a phone, use Add to Home Screen (Safari on iPhone, Chrome on Android) to install it like an app. The live camera needs an https link and camera permission. Photos stay in the browser and are never uploaded.

## Run locally

    python3 -m http.server 8000

Then open http://localhost:8000.

## Publish

Run `./publish.sh` (needs the GitHub CLI signed in), or create a GitHub repo, upload these files, and turn on Pages (Settings, Pages, Deploy from branch, main, root).
