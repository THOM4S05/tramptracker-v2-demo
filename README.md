# Tramptracker V2 Demo

A standalone GitHub Pages site for the ten-skill Liam Varsities Routine. Visitors can judge and save a scorecard, apply the recorded computer estimates, and reset the demo to try again. Drafts and scores are stored in the visitor’s browser.

## Preview

From the Tramptracker workspace root, run:

```powershell
python scripts/serve-shared-viewer.py --directory v2-demo --port 8770
```

Open [the local demo](http://127.0.0.1:8770/). The preview server supports the byte-range requests used for video seeking.

## Publish on GitHub Pages

1. Use a dedicated demo repository. GitHub Pages visitors can download the bundled routine footage.
2. Put the **contents** of this folder in the repository root, including `.nojekyll`, the `judging` directory, and both MP4s. Commit and push with Git or GitHub Desktop. The HD video exceeds the [GitHub browser upload limit](https://docs.github.com/en/repositories/working-with-files/managing-files/adding-a-file-to-a-repository).
3. In **Settings → Pages**, choose **Deploy from a branch**, select the branch containing the files and **/(root)**, then save.
4. Open the published URL from Pages and verify video playback and a save/reset cycle.

[GitHub Pages publishing settings](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
