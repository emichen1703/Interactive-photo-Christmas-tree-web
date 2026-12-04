# Christmas in Starlight

A personalized, interactive 3D Christmas card built with React, TypeScript, and Three.js.

[Live demo](https://christmas-in-starlight.cycemily.chatgpt.site/)

## Experience

- Enter a recipient's name to open a personalized greeting.
- Rotate and zoom the particle tree with a mouse or touch. Double-click or double-tap the scene to disperse or reassemble it.
- Enable the camera to control the tree with one hand. Open your palm to disperse it, make a fist to reassemble it, and move your hand sideways to rotate. Pinch your thumb and index finger to open or close the highlighted photo.
- Upload up to six photos and edit their captions. Camera processing and photo storage stay in the browser.

## Implementation

React Three Fiber renders the tree and ornaments. Drei supplies orbit controls, and React Three Postprocessing adds bloom. MediaPipe Gesture Recognizer provides hand landmarks and gesture classifications. The browser loads the model, WebAssembly, fonts, images, and soundtrack from the same origin.

## Development

```sh
npm ci
npm run dev
```

`npm run build` type-checks the project and creates the static site in `dist/`. The build copies the MediaPipe runtime from the pinned dependency. Serve the result under HTTPS for camera access, or use localhost during development.
