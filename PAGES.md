# Pages publishing

1. Sync the files to https://github.com/onegayunicorn/quantum-reality-toolkit.
2. Open **Settings → Pages**.
3. Choose **Deploy from a branch**, branch **main**, folder **/(root)**.
4. Save and wait for the Pages build.
5. Launch the main app at https://onegayunicorn.github.io/quantum-reality-toolkit/index.html

The repository root also serves `index.html` automatically at https://onegayunicorn.github.io/quantum-reality-toolkit/. The publishing control panel remains separate at `publish.html`. The app's **Enable / check Pages** button can request this configuration through GitHub's API when supplied a token with Pages administration permission. A successful API request does not mean the build has finished.
