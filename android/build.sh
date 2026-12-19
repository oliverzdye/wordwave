#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export JAVA_HOME="${JAVA_HOME:-/Applications/Android Studio.app/Contents/jbr/Contents/Home}"
sdk="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export PATH="$JAVA_HOME/bin:$sdk/build-tools/36.1.0:$PATH"
platform="$sdk/platforms/android-36/android.jar"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/res/drawable-nodpi" "$work/classes" android/build
cp public/icons/home-512.png "$work/res/drawable-nodpi/icon.png"
cp -R android/res/values "$work/res/"
npx --no-install tsc --noEmit
npx --no-install vite build --mode android --outDir "$work/web"
aapt2 compile --dir "$work/res" -o "$work/res.zip"
aapt2 link -I "$platform" --manifest android/AndroidManifest.xml -A "$work/web" -o "$work/app.apk" "$work/res.zip"
javac --release 17 -classpath "$platform" -d "$work/classes" android/src/*.java
d8 --min-api 26 --lib "$platform" --output "$work" "$work"/classes/app/wordwave/mobile/*.class
(cd "$work" && zip -q app.apk classes.dex)
zipalign -f -P 16 4 "$work/app.apk" "$work/aligned.apk"
key="$HOME/.android/debug.keystore"
if [[ ! -f "$key" ]]; then
  mkdir -p "$HOME/.android"
  keytool -genkeypair -keystore "$key" -storepass android -keypass android -alias androiddebugkey -keyalg RSA -validity 10000 -dname "CN=Android Debug"
fi
apk=android/build/WordWave-debug.apk
apksigner sign --ks "$key" --ks-key-alias androiddebugkey --ks-pass pass:android --out "$apk" "$work/aligned.apk"
apksigner verify "$apk"
echo "$apk"
