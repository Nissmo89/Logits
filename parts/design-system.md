# Logits UI and UX Design System

> First visual direction and design rules for the beginner coding workspace. This is a practical starting system, not a permanent brand guide.

## Product feeling

**A welcoming coding workbook:** calm enough to focus, warm enough to feel approachable, and tactile enough to invite experimentation. The interface should feel like a learning tool rather than a contest dashboard or a generic admin panel.

## Visual direction

- Use a warm off-white canvas, paper-white content surfaces, dark ink text, and a restrained teal for the main action and active navigation.
- Use muted coral for optional exploration and small highlights; reserve green and red for success and error feedback.
- Keep the code editor dark to create a clear work area, with readable syntax colors and a comfortable line height.
- Use simple geometry and small illustrative details from the lesson itself. Avoid decorative gradients, fake account controls, excessive badges, and card-on-card layouts.
- Keep the browser UI self-contained and offline-friendly; use system font stacks rather than loading web fonts at runtime.

## Visual hierarchy

1. On a new problem, show the problem goal and short guided lesson first.
2. Make one clear next step: open the coding workspace after the learner has the core idea.
3. In the workspace, keep the prompt and lesson available while the editor and results share the screen.
4. Hide detailed solving steps and prerequisite maps until the learner asks for them.
5. Give the most important information the largest type and strongest contrast. Use a small, consistent type scale and spacing rhythm rather than many tiny labels.

## Color roles

| Role | Starting token | Use |
|---|---|---|
| Page canvas | `#F4F2EC` | Warm neutral background |
| Surface | `#FFFEFA` | Main content areas |
| Main ink | `#1D2D34` | Headings and body text |
| Secondary ink | `#52636A` | Supporting explanations |
| Primary teal | `#205C55` | Main actions and current navigation |
| Teal tint | `#E7F1ED` | Learning step backgrounds |
| Coral | `#A84F38` | Exploration and occasional emphasis |
| Coral tint | `#F8E9E2` | Optional activity backgrounds |
| Success | `#226A46` | Passed state, paired with a label/icon |
| Error | `#A43F3F` | Needs-work state, paired with a label/icon |
| Editor | `#172830` | Code surface |

Use color to guide attention and group related actions. It should not carry a result by itself; include words or symbols such as **Passed ✓** and **Needs a look !**.

## Typography and spacing

- Use the platform sans-serif stack for interface and lesson text; use a platform monospace stack for code, input/output, and short formulas.
- Body copy should be comfortably readable at 15–17 px, with supporting text generally at least 13 px.
- Use three main text scales: page/problem title, section heading, and body/supporting copy. Small uppercase labels are secondary metadata only.
- Keep paragraphs short, with clear line height and a readable maximum width.
- Use an 8 px spacing base: 8, 16, 24, 32, and 48 px for common gaps.
- Use borders to define real work areas; use whitespace and alignment to group related content.

## Interaction rules

- Use progressive disclosure for the optional **“What do I need first?”** map and detailed solution flow.
- Keep the primary action visually distinct and use a verb that says what happens next.
- Give buttons and inputs clear hover, active, disabled, and keyboard-focus states.
- Use minimum 40 px controls for common actions; keep adjacent controls separated.
- Save learner code locally and make the local-only nature visible without pretending an account exists.
- Keep editor, result feedback, playground input, and explanatory copy understandable when color is removed or contrast is reduced.

## Accessibility targets

- Meet WCAG 2.2 AA text contrast: at least 4.5:1 for normal text and 3:1 for large text.
- Meet WCAG 2.2 Target Size (Minimum): interactive targets at least 24 × 24 CSS px or sufficiently separated; use larger controls where practical.
- Do not use color alone for links, correctness, selected states, or errors.
- Keep keyboard access, visible focus, responsive reflow, and reduced-motion support.

## Principles and references

- [W3C WCAG 2.2: Contrast (Minimum)](https://www.w3.org/TR/WCAG22/#contrast-minimum)
- [W3C WAI: Understanding Use of Color](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)
- [W3C WAI: Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
- [Nielsen Norman Group: 5 Principles of Visual Design in UX](https://www.nngroup.com/articles/principles-visual-design/)
- [Nielsen Norman Group: Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/)
- [Nielsen Norman Group: The Aesthetic-Usability Effect](https://www.nngroup.com/articles/aesthetic-usability-effect/)

These references inform visual hierarchy, progressive disclosure, and accessibility thresholds. A more attractive screen still needs to be judged by whether learners can find the next step, understand the feedback, and complete the task.
