import { execSync } from 'child_process';
import fs from 'fs';

const publicDir = 'client/public';

console.log("Generating icon assets from client/public/edufinix-logo.png...");

// Step 1: Crop emblem tightly (w=204, h=204, x=211, y=499)
execSync(`ffmpeg -y -i "${publicDir}/edufinix-logo.png" -filter_complex "[0:v]crop=204:204:211:499[emblem]" -map "[emblem]" -vframes 1 /tmp/emblem_raw.png`);

// Step 2: 512x512 PWA Standard Icon
execSync(`ffmpeg -y -f lavfi -i "color=c=0x1a214d:s=512x512" -i /tmp/emblem_raw.png -filter_complex "[1:v]scale=340:340:flags=lanczos[scaled];[0:v][scaled]overlay=86:86" -vframes 1 "${publicDir}/pwa-512x512.png"`);

// Step 3: 512x512 Maskable PWA Icon (safe zone padding: 290x290 emblem inside 512x512)
execSync(`ffmpeg -y -f lavfi -i "color=c=0x1a214d:s=512x512" -i /tmp/emblem_raw.png -filter_complex "[1:v]scale=290:290:flags=lanczos[scaled];[0:v][scaled]overlay=111:111" -vframes 1 "${publicDir}/maskable-icon-512x512.png"`);

// Step 4: 192x192 PWA Icon
execSync(`ffmpeg -y -f lavfi -i "color=c=0x1a214d:s=192x192" -i /tmp/emblem_raw.png -filter_complex "[1:v]scale=132:132:flags=lanczos[scaled];[0:v][scaled]overlay=30:30" -vframes 1 "${publicDir}/pwa-192x192.png"`);

// Step 5: 180x180 Apple Touch Icon
execSync(`ffmpeg -y -f lavfi -i "color=c=0x1a214d:s=180x180" -i /tmp/emblem_raw.png -filter_complex "[1:v]scale=124:124:flags=lanczos[scaled];[0:v][scaled]overlay=28:28" -vframes 1 "${publicDir}/apple-touch-icon.png"`);

// Step 6: 32x32 Favicon PNG
execSync(`ffmpeg -y -f lavfi -i "color=c=0x1a214d:s=32x32" -i /tmp/emblem_raw.png -filter_complex "[1:v]scale=24:24:flags=lanczos[scaled];[0:v][scaled]overlay=4:4" -vframes 1 "${publicDir}/favicon-32x32.png"`);

// Step 7: 16x16 Favicon PNG
execSync(`ffmpeg -y -f lavfi -i "color=c=0x1a214d:s=16x16" -i /tmp/emblem_raw.png -filter_complex "[1:v]scale=14:14:flags=lanczos[scaled];[0:v][scaled]overlay=1:1" -vframes 1 "${publicDir}/favicon-16x16.png"`);

// Step 8: Multi-size Favicon ICO
// Use sips/ffmpeg to produce standard Windows / browser ICO
execSync(`ffmpeg -y -i "${publicDir}/favicon-32x32.png" "${publicDir}/favicon.ico"`);

console.log("SUCCESS: All icon PNGs and favicon.ico generated!");
