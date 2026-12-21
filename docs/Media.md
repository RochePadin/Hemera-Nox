# Local review photos, video and return evidence

## Set up the decoder

Follow the [local workflow](Architecture.md#local-workflow). From the project root on Windows 10 or later, x64, run these commands in order.

```powershell
.\scripts\local.ps1
.\scripts\media-tools.ps1
```

The [setup script](../scripts/media-tools.ps1) verifies the archive before expanding it into the ignored `.local/tools/ffmpeg-9.1-essentials_build` directory. It leaves PATH and system installations alone. The app uses only this directory. Missing tools make uploads unavailable. Existing media can still be read.

[FFmpeg lists Gyan as a Windows binary provider](https://ffmpeg.org/download.html). These [9.1 Essentials builds](https://www.gyan.dev/ffmpeg/builds/) include FFmpeg and ffprobe, licensed under the GNU GPL version 3 as recorded in the extracted LICENSE. Keep binaries and archives local. The repository distributes only setup instructions and the script. For upgrades, review platform support, license, the vendor digest and the matching [source revision](https://github.com/FFmpeg/FFmpeg/commit/74e4393595) before changing the pin. Verify both executables and rerun the upload suite.

| File | SHA-256 |
| --- | --- |
| [ffmpeg-9.1-essentials_build.zip](https://www.gyan.dev/ffmpeg/builds/packages/ffmpeg-9.1-essentials_build.zip) | `b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd` |
| ffmpeg.exe | `ed8f66cb877087a96f5bbb40a2944f0e764f2ad8870d5cb647360d912e62bc07` |
| ffprobe.exe | `df0199f606faa88e9ad192732a7c3987acfb647663534c297772e17730611a08` |

## Uploads and access

An active customer sends one binary body per `POST /api/v1/media?purpose=REVIEW` or `purpose=RETURN`. Use the file's MIME type, a matching Origin and `X-HN-Request: 1`. The response contains `data.id`. Include these UUIDs as an ordered `mediaIds` array in the review or return. A return retry uses the same key and body, including the media order.

| Input | Limits | Stored format |
| --- | --- | --- |
| JPEG, PNG or WebP still | Five per submission, 5 MiB each, 16 million pixels | JPEG |
| MP4 or WebM video | One per review, 25 MiB, 15 seconds including audio, 1920 × 1080 or portrait equivalent | WebM |

The binary handler counts bytes directly from the stream. The JSON limit stays at 64 KiB. The local app limits a customer to twelve attempts per rolling minute and 60 MiB of staged files, counting both input and output during conversion. A database advisory lock serializes decoding. The decoder checks signatures, streams, dimensions and timing, then re-encodes with metadata removed and probes the result. It runs with local file access, no shell or network protocols, bounded allocations and a 30-second deadline. If an upload fails, retry or dismiss it before submitting.

Every read of `GET /api/v1/media/{id}`, including a byte range, checks current access. Only approved review media is public. Rejection withdraws public access immediately. The owner retains access and staff require moderation rights for review media or inspection rights for return evidence. Unlinked uploads are private to their owner. Responses use private no-store caching and nosniff. The image optimizer accepts only catalog art. Avoid personal details in any material intended for publication.

## Retention and recovery

Keep `.local/media` outside public assets and version control. Automated testing uses `.local/tmp/media-test` with the isolated test database. File names are server-generated UUIDs. Discarded form selections and failed submissions leave unlinked uploads available for up to 24 hours. Later uploads reclaim expired rows in batches. Cleanup locks and rechecks unlinked rows, skipping those locked by another transaction. Submission locks, validates and links the files within the transaction that creates the review or return. A linked file survives rejection, appeal and refund.

After a process or disk failure, preserve the database and media directory together. A filesystem write and a database commit can fail independently. Compare orphan candidates against the matching database with the app stopped before any manual recovery. Never clear the media directory to repair an upload.

## Verify

Run these focused checks sequentially against the project test database after [local setup](Architecture.md#local-workflow).

```powershell
.\scripts\local.ps1
pnpm.cmd test:integration media.test.ts
pnpm.cmd test:e2e media.spec.ts commerce.spec.ts --grep "star-only|withdraws media|review moderation"
```

Use synthetic files. Verify failed upload, retry and cancellation, a star-only review, a helpful vote and its removal. Approve an attachment, request a byte range as a guest, reject it with a reason and repeat the same request. The guest should receive 206 followed by 404. Confirm the buyer still sees the attachment and a different customer cannot read return evidence.
