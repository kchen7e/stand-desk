"use client";

import { App, ConfigProvider, theme } from "antd";
import type { ReactNode } from "react";

const fontFamily =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

export default function Providers({ children }: { children: ReactNode }) {
  return (
    <ConfigProvider
      button={{ autoInsertSpace: false }}
      theme={{
        algorithm: theme.darkAlgorithm,
        token: {
          colorPrimary: "#5b8cff",
          colorSuccess: "#34d399",
          colorError: "#f87171",
          colorInfo: "#5b8cff",
          colorBgBase: "#070d1a",
          colorBgContainer: "#0f1a2e",
          colorBgElevated: "#152238",
          colorBorder: "#22324f",
          colorBorderSecondary: "#17253b",
          colorText: "#e6edf9",
          colorTextSecondary: "#9db0cc",
          colorTextTertiary: "#7d90ad",
          colorTextQuaternary: "#5d708c",
          borderRadius: 12,
          fontFamily,
        },
        components: {
          Card: { colorBgContainer: "rgba(15, 26, 46, 0.82)" },
          Button: { primaryShadow: "none" },
        },
      }}
    >
      <App>{children}</App>
    </ConfigProvider>
  );
}
