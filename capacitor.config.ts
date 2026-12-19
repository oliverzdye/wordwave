import type { CapacitorConfig } from "@capacitor/cli";

export default {
  appId: "com.wordwave.learning",
  appName: "WordWave",
  webDir: "dist-ios",
  ios: { contentInset: "never", backgroundColor: "#101010" },
  plugins: { CapacitorHttp: { enabled: true } },
} satisfies CapacitorConfig;
