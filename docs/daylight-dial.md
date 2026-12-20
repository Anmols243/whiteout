# Daylight Dial

Whiteout mounts a compact React and TypeScript adaptation of the Daylight Dial by Louis Studios beside the clock. The source is [components/ui/daylight-dial.tsx](../components/ui/daylight-dial.tsx), and [components/mount-theme.tsx](../components/mount-theme.tsx) connects it to Whiteout's saved theme. The static page sets the theme before requesting its stylesheet. The dial responds to a click, horizontal turn, Space, Enter, arrow keys, Home and End. With reduced motion, it switches directly.

The site starts at [web/index.html](../web/index.html). Shared tokens and component styles live in [web/style.css](../web/style.css), and release-only styles live in [release/overlay/release.css](../release/overlay/release.css). Whiteout's ZIP uses the checked-in browser bundle so the Python release build can run without npm. After changing the TypeScript source, run these commands from the repository root and include the regenerated `web/daylight-dial.js` in the change.

```powershell
npm ci
npm run check:ui
npm run build:ui
```

## Using the component in a shadcn project

Whiteout uses its own styles. To use the dial alongside shadcn components, run the [shadcn Vite setup](https://ui.shadcn.com/docs/installation/vite) in a separate project directory and select a TypeScript setup.

```powershell
npx shadcn@latest init -t vite
```

For an existing Vite React project, install Tailwind with `npm install tailwindcss @tailwindcss/vite`. Add the `tailwindcss()` plugin from `@tailwindcss/vite` to the Vite config and add `@import "tailwindcss";` to the global stylesheet. Then run `npx shadcn@latest init` in that project. For a JavaScript project you want to convert in place, run `npm install -D typescript @types/react @types/react-dom`, configure the JSX transform in `tsconfig.json`, and rename the entry and component files to `.tsx`. [Tailwind Vite setup](https://tailwindcss.com/docs/installation/using-vite)

Place `daylight-dial.tsx` under the directory resolved by the `ui` alias in `components.json`, such as `src/components/ui` when `@` resolves to `src`. The shared folder keeps generated primitives and local UI components discoverable under `@/components/ui`. Point `tailwind.css` at the project's global stylesheet, such as `src/index.css`. The dial accepts a controlled `value` and `onChange` callback. Copy its `.daylight-dial` CSS from Whiteout's stylesheet to preserve its hit area and keyboard focus styling. [shadcn configuration reference](https://ui.shadcn.com/docs/components-json)
