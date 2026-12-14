# LocalConvert for Android

An offline Android WebView wrapper around the same single-file LocalConvert app. Android 8.0+ and a current Android System WebView are required. Open supported images, PDFs, and Office files in Android’s system picker, then choose a save location for the result. The APK contains the exact offline web HTML with its hashed Content Security Policy. English, Bangla and Hindi OCR are bundled. The wrapper does not request Internet or storage permissions. Picker availability and supported codecs vary by device. Folder selection is not supported in the Android wrapper, and an individual export is limited to 64 MiB.

## Build

1. Build the web app (in the repo’s `image converter` directory, run `npm ci` and `npm run build`).
2. Install JDK 21, Python 3, Android SDK Platform 35 and Build Tools 35.0.0. The optional `ECJ_JAR` environment variable points to Eclipse’s Java compiler if using a JRE without javac.
3. Set `ANDROID_JAR` and `ANDROID_BUILD_TOOLS` to the platform jar and build tools directory. Set `LOCALCONVERT_KEYSTORE` to your private signing key, `LOCALCONVERT_KEY_PASSWORD` via your shell's secure secret mechanism, and optionally `LOCALCONVERT_KEY_ALIAS` (default: localconvert). Never commit the key or password. Updates to the same Android installation require the same key.
4. From the repository root:

```sh
bash android/build.sh 'image converter/dist/LocalConvert-Offline-Standalone.zip' LocalConvert-Android-v2.2.0.apk
```

Version 2.2.0 uses Android versionCode 20200. The build checks APK signature, alignment, and manifest metadata. Those checks do not replace installing and exercising the file chooser and export on an Android device.
