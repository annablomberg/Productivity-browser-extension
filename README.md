# Anna's productivity timer

Build with `npm run build`, then open `chrome://extensions`, enable Developer mode, and choose **Load unpacked**. Select this project's **`dist` folder**, which contains `manifest.json`. After later builds, click **Reload** on the extension card.

Click the extension's toolbar icon from any page, including `chrome://extensions`, to open the timer in a separate small window. It stays open when you click elsewhere or switch tabs. Clicking the icon again focuses the same window. Closing the window does not reset the saved stopwatch.

If the window does not appear, check **Errors** on the extension card in `chrome://extensions`.

## YouTube Shorts blocker

Open **Blockers** in the extension window and turn on **YouTube Shorts**. The setting is saved in Chrome, hides Shorts entries on YouTube, and redirects direct Shorts pages to the YouTube home page. Reload the unpacked extension after building to activate the YouTube content script.

To block all of YouTube, turn on the separate **YouTube** switch directly below the Shorts switch. New visits open an extension blocking page, and open YouTube tabs are redirected there when the switch is enabled. Use **Open blocker settings** on that page to turn the switch off.

## Google Calendar activity logging

On the timer page, choose **+ Add activity** to save a name, Calendar color and optional weekly goal in hours. Choose a saved activity from the dropdown before starting. Use **Google Calendar color** beside it to change the color. The activity stays locked while the timer is running or paused.

The timer saves each focused session as one event on a separate **Activity Tracker** calendar. The event spans the first start to the last active moment and uses the selected color. After the first connection, **Stop and save** stores your session locally and frees the timer immediately, even offline. Both pages include pending sessions in your totals. Each session keeps its original ID on retry so a lost response won’t cause a duplicate.

### Calendar sync

The timer and weekly tracker share one connection. They show cached hours while syncing, after you reopen the extension and during temporary outages. The extension checks Calendar after a save, when the network returns, on returning to the window after 30 seconds and every five minutes while open. Temporary failures retry with increasing delays. The small refresh icon runs a check on demand.

While the window is closed, pending uploads stay in local extension storage until you reopen it. Keep the extension installed and its data intact while sessions are pending. Once synchronized, Google Calendar is the source of truth. Only tracked sessions for the week and pending uploads are cached locally. Web access tokens stay in browser session storage.

If Google requires sign-in, choose **Reconnect Google Calendar** on either page and use the account that owns the tracker. If the original calendar is inaccessible, queued sessions stay local until access is restored.

The timer page shows today's focused time by activity. **Weekly tracker** shows the overall total and each activity's hours from local Monday through Sunday. Both exclude pauses, including across day and week boundaries. Edit a goal in hours (for example, 2.5) and press Enter or leave the field to save. Clear the field to remove the goal.

The picker also includes activities logged this week with the old timer. To remove an activity and its goal, select it, reopen the activity dropdown and choose **Delete activity**. This hides its daily and weekly breakdowns while keeping Calendar events and overall weekly hours. Adding the same name again brings back its tracked time.

## Vite template notes

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])

```

You can also install [eslint-plugin-react-x](https://npmx.dev/package/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://npmx.dev/package/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])

```
