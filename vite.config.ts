import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// @ts-expect-error process is a nodejs global
const host = process.env.TAURI_DEV_HOST;

function enhancedGlyphAtlas(): Plugin {
  return {
    name: "shellboard-enhanced-glyph-atlas",
    enforce: "pre",
    transform(code, id) {
      const path = id.split("?", 1)[0].replaceAll("\\", "/");
      if (!path.endsWith("/@xterm/addon-webgl/lib/addon-webgl.mjs")) return;
      // The pinned add-on has no glyph raster hook. Patch its ESM atlas after
      // rasterization and before transparent pixels are cleared or cached.
      const readPixels = "this._tmpCtx.restore();let g=this._tmpCtx.getImageData(0,0,this._tmpCanvas.width,this._tmpCanvas.height),b;if(this._config.allowTransparency?b=Jr(g):b=Di(g,w,we,v),b)";
      const fontAssignment = "this._tmpCtx.font=`${ue} ${G} ${this._config.fontSize*this._config.devicePixelRatio}px ${this._config.fontFamily}`";
      const cursorColors = "this._cellColorResolver.result.fg=50331648|this._themeService.colors.cursorAccent.rgba>>8&16777215,this._cellColorResolver.result.bg=50331648|this._themeService.colors.cursor.rgba>>8&16777215";
      // Round to the closest device pixel. Flooring made the 1× grid several
      // columns wider than the DOM renderer at the same font size.
      const cellWidth = "this.dimensions.device.char.width=Math.floor(this._charSizeService.width*this._devicePixelRatio)";
      if ([readPixels, fontAssignment, cursorColors, cellWidth].some((anchor) => code.split(anchor).length !== 2)) {
        this.error("The pinned xterm WebGL atlas changed. Review the glyph contrast patch.");
      }
      return 'import { enhanceGlyphContrast } from "/src/utils/enhanceGlyphContrast.ts";\n' +
        code.replace(readPixels, readPixels
          .replace("this._tmpCtx.restore();", "")
          .replace("if(this._config.allowTransparency",
            "const shellboardEnhanced=!se&&!this._workAttributeData.isUnderline()&&!this._workAttributeData.isStrikethrough()&&!this._workAttributeData.isOverline()&&enhanceGlyphContrast(g,this._tmpCtx,a,A,A+this._config.deviceCharHeight,w.rgba,we.rgba);this._tmpCtx.restore();if(shellboardEnhanced||this._config.allowTransparency"))
          .replace(fontAssignment, `this._tmpCtx.font=(${fontAssignment.slice("this._tmpCtx.font=".length)}).trim()`)
          // Keep the glyph style bits, excluding inverse since the new
          // foreground and background already encode the cursor colors.
          .replace(cursorColors, cursorColors
            .replace("result.fg=", "result.fg=(this._cellColorResolver.result.fg&0xf8000000)|")
            .replace("result.bg=", "result.bg=(this._cellColorResolver.result.bg&0x7c000000)|"))
          .replace(cellWidth, cellWidth.replace("Math.floor", "Math.round"));
    },
  };
}

// https://vite.dev/config/
export default defineConfig(async () => ({
  plugins: [react(), enhancedGlyphAtlas()],
  optimizeDeps: { exclude: ["@xterm/addon-webgl"] },

  // react-mosaic-component's transitive react-dnd-multi-backend ships its own
  // nested react-dom@18, and Vite 8 / Rolldown no longer dedupes it
  // implicitly the way Vite 7 / Rollup did. Without this we end up with two
  // React copies in the bundle and ReactSharedInternals goes undefined at
  // runtime ("ReactCurrentDispatcher" error on boot).
  resolve: {
    dedupe: ["react", "react-dom"],
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
