# Publishing Problem Updates

Logits can download new and edited problems from GitHub without requiring learners to download a new app build. The published manifest is the discovery point for the content feed.

## Add a problem

Create a folder whose name exactly matches the problem's `id`, then copy an existing problem as a complete template:

```powershell
New-Item -ItemType Directory content/problems/my-problem
Copy-Item content/problems/check-even-or-odd/problem.json `
  content/problems/my-problem/problem.json
```

Edit `content/problems/my-problem/problem.json`. The folder name and JSON `id` must match, and the problem should include the fields used by the app, including its description, input/output format, hints, and `test_cases`.

You can include `"schema_version": 1` in new problem files. Existing files without that field remain supported as legacy version 1 content.

## Publish the update

Regenerate and verify the manifest after adding or editing any problem:

```powershell
node tools/build-manifest.mjs
node tools/build-manifest.mjs --check
```

Commit and push both the problem file and `content/manifest.json`:

```powershell
git add content/problems/my-problem/problem.json content/manifest.json
git commit -m "Add my problem"
git push origin main
```

The manifest must be pushed. If only the problem file is pushed, Logits will not discover it.

## How learners receive updates

The default feed is:

```text
https://raw.githubusercontent.com/Nissmo89/Logits/main/content/manifest.json
```

When Logits starts, it checks the manifest in the background. It compares SHA-256 hashes and downloads only new or changed `problem.json` files. Each download is verified, validated, and atomically saved in the learner's local content cache. Downloaded content overrides bundled content with the same ID.

Learners can also click the **Saved locally** pill on the problems page and choose **Check for updates**. That immediately refreshes the problem list. There is no continuous polling while the app is open, so an already-running app should use that action or be restarted.

Editing an existing problem works the same way: edit the file, regenerate the manifest, commit, and push. The changed hash causes clients to download the new version.

## Using a different repository

Set `LOGITS_FEED_URL` before launching Logits. The URL must point to the published `manifest.json`; problem paths are resolved relative to that file.

```powershell
$env:LOGITS_FEED_URL = "https://raw.githubusercontent.com/YOUR_NAME/YOUR_REPO/main/content/manifest.json"
cargo run -- --no-browser
```

Content additions and edits are supported. Removing a problem from GitHub does not currently remove a previously cached or bundled problem from learners' apps.
