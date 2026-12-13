# Resources

> External libraries, tools, and visual references selected for Logits.

## Math & Graph Visualizations

- **[Mafs (`mafs.dev`)](https://mafs.dev/)** — Selected for interactive math, coordinate, vector, function, and graph visualizations and playgrounds in math-related problems and lessons.
  - **Use cases:** Interactive coordinate planes, vector manipulation, function plotting, geometric intuition, and live parameter exploration.
  - **Notes:** Keep offline/local bundling requirements in mind when integrating into the browser UI so Logits remains self-contained.

## Animations

- **[Manim (`manim.community`)](https://www.manim.community/)** — Selected for creating programmatic mathematical and algorithmic animations for lessons and concept explanations.
  - **Use cases:** Step-by-step concept animations, algorithm walkthroughs, and visual intuition clips that complement interactive playgrounds.
  - **Notes:** Render animations ahead of time as local media assets so the browser app stays fast and offline-friendly.
- **[Motion (`motion.dev`)](https://motion.dev/)** — Selected for interactive web UI animations, transitions, and micro-interactions.
  - **Use cases:** Smooth panel/tab transitions, interactive playground state animations, step highlights, and tactile UI feedback.
  - **Notes:** Respect `prefers-reduced-motion` and bundle locally for offline use.
