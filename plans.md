# Project Plan

> Working document. This plan grows from our project discussion. Items marked **Open** are questions, not decisions.

## Project summary

A beginner-first code problem-solving platform. It combines the practice format of coding challenge sites with the guided teaching and interactive exploration found in learning platforms such as Brilliant and DeepML.

The goal is not only to check whether a learner can solve a problem. Each problem should help them understand the concept, explore how it behaves, and then apply it in code.

## Initial content scope

- **Beta focus:** Basic-to-medium logic-building problems.
- **Later expansion:** Subject categories such as math, machine learning, and calculus may be added later. They are not beta categories yet.
- **Problem collection:** Start with a selected set of problems; the exact list is **Open**.
- **Learning section:** Plan for a separate section with structured topic coverage, in addition to the problem-solving area. Its beta timing and curriculum are **Open**.

## Intended learner

- **Primary audience:** People who are new to programming or still learning foundational concepts.
- **Starting point:** **Open** — decide whether to focus on absolute beginners, learners with some coding experience, or both.
- **First programming language:** Python.

## Product principles

1. Teach the idea before expecting the learner to solve the full problem.
2. Let learners experiment with inputs and see how the concept behaves.
3. Connect the interactive model to the code they need to write.
4. Use varied inputs so learners can discover rules instead of memorizing one example.
5. Keep explanations and feedback supportive and understandable to a beginner.

## Beta delivery shape

- **Platform:** Web-based app.
- **Launch model:** A lightweight, portable console app runs the local backend, starts a server on an available local port, and opens the app UI in the browser.
- **UI shell:** Browser-based. No desktop GUI is required for the beta.
- **Backend language:** Rust for the first local server and judge.
- **Code execution:** The local Rust backend invokes the Wasmer CLI and a pinned Python WASI package. The browser only hosts the learning UI and editor.
- **UI direction:** Build the Logits learning and problem-solving experience for this product. Reuse the CodeMirror editor assets and Wasmer workflow from SyntaxFlow without adopting its Qt desktop shell or product flow.

## Initial learning loop

1. Introduce the concept in a short guided lesson.
2. Move into a combined problem workspace with the problem statement, code editor, and interactive playground together; keep the lesson available alongside the workspace.
3. Let the learner vary inputs and connect the playground behavior to the code task.
4. Give feedback that helps them understand and correct their approach.

The detailed lesson format, feedback style, and relationship between the playground and code editor are **Open**.

## Initial project parts

- [Learning experience](parts/learning-experience.md) — teaching, exploration, practice, and feedback.
- [Problem workspace](parts/problem-workspace.md) — problem statement, code editor, and interactive playground.
- [Learning path](parts/learning-path.md) — a separate, structured way to learn topics.
- [Problem connections](parts/problem-connections.md) — the optional **“What do I need first?”** map, with links to ideas and subproblems that support a problem.
- [Design system](parts/design-system.md) — visual direction, accessibility targets, and layout principles.

## Inspirations

- **Brilliant:** Inspiration for teaching concepts through guided, interactive learning.
- **DeepML:** Inspiration for pairing coding problems with an interactive or graphical view that helps learners understand inputs and expected behavior.
- **LeetCode, HackerRank, CodeChef:** References for the coding problem and code submission format. The beginner teaching experience is the key product distinction.

These are directional references, not a requirement to copy their interface or content.

## Existing project to reuse

- **SyntaxFlow:** [GitHub repository](https://github.com/Nissmo89/SyntaxFlow), inspected at commit `040f0419378d512c532baf8c8cde6ab47cd5d6fe`.
- Initial reuse candidates and integration notes: [SyntaxFlow reuse plan](parts/syntaxflow-reuse.md).
- **Important open item:** The inspected checkout has no top-level `LICENSE` file. Confirm reuse rights and licensing before redistributing copied code, or add/identify the applicable license if this is your project.

## First working slice

- **Problem:** Reverse the digits of a non-negative integer.
- **Learning:** Guided lesson, input playground, optional **“What do I need first?”** map, digit-count subproblem, and shared concept cards in the Learning Path view.
- **Editor:** CodeMirror-based Python editor; code is saved locally in the browser.
- **Judge:** Rust console server invokes Wasmer's Python WASI package and compares output against visible examples and hidden cases.
- **Runtime safety:** Bind the HTTP service to loopback, mount only a temporary per-run directory in Wasmer, and apply time/output limits.
- **Implementation notes:** [Local runtime and judge](parts/local-runtime-and-judge.md).
- **Current status:** Builds and runs locally. Checked the standard reverse loop and the `math.log10` approach from our discussion: both pass all 5 cases. A deliberately incorrect solution fails 4 of 5.
- **Packaging gap:** Wasmer and its Python package are installed/cached on this development machine but are not bundled with Logits yet.

## Assets and resources

- **Assets needed:** **Open** — likely includes diagrams or visualizations for concepts; identify specific needs as the first lessons are chosen.
- **Resource paths:** Keep project-owned lesson content, code, and visual assets in clearly named repository folders. Exact folder layout is **Open** until implementation needs are clearer.
- **External learning or technical sources:** **Open** — record specific URLs and usage notes here when selected.

## Reusability

Prefer reusable building blocks for recurring parts of a lesson or problem, such as:

- lesson explanations and checkpoints;
- interactive playgrounds that accept different inputs;
- problem statements, examples, and test cases;
- code editor and run/feedback behavior.

The implementation approach and reusable code boundaries are **Open** until the technology stack and first problem are chosen.

## Open decisions

- Should the launcher open the default browser automatically, or print the local URL and let the learner open it?
- What specific starting level within basic-to-medium logic building should the beta target?
- What exact problems should be included in the initial collection?
- Should the separate learning section be part of the first beta or a later milestone?
- How should prerequisite ideas and related problems be represented and navigated?
- What is the first concept/problem that best demonstrates the experience?
- How much teaching should happen before the learner reaches the editor?
- Should the playground and editor share inputs or update each other?
- What should happen when code is wrong: hints, step-by-step feedback, test results, or a combination?
- What belongs in the first beta, and what can wait?
- How should we package Wasmer and pre-cache the Python WASI runtime for portable/offline use?
- Which asset sources fit the chosen beta scope?

## Discussion log

### Initial concept

The platform should feel like a coding problem-solving site for beginners, while teaching concepts before and during problem solving. A key inspiration is a problem workspace where the learner can interact with a graphical model—for example, changing vector coordinates and seeing how magnitude relates to them—rather than relying only on a few fixed examples.

### First experience decision

Start each problem with a short guided introduction, then move to a combined workspace with the lesson available alongside the problem statement, playground, and editor.

### Initial scope and learning structure

The beta should focus on basic-to-medium logic-building problems. Broader categories such as math, machine learning, and calculus may be considered later. The product should also plan for a separate structured learning section, and problems may connect to smaller prerequisite ideas or subproblems. The exact problem list, path curriculum, timing, and relationship model remain open.

### Problem decomposition example

For reversing an integer, one learner-derived approach finds the last digit, determines its decimal place using `int(log10(n))`, adds that digit at the corresponding power of ten, and repeats. This highlights a smaller supporting question: how can we find the number's digit count or highest decimal place? Preserve such alternative routes and connect them to focused subproblems, without presenting one route as the only valid one. This example assumes positive integers; edge-case behavior is not yet specified.

### Optional support map

Each problem may offer a **“What do I need first?”** link. The map appears only when requested and initially shows the problem's flow and prerequisites. Learners can choose to reveal a clearer step-by-step explanation if they want it, and can learn, explore, or solve connected parts before returning to the main problem. This is optional support: a learner who is unfamiliar with the problem should be taught and supported so they can solve it, rather than treated as if they failed a test.

Concept links in this map should reuse the same core lessons available in the separate Learning section. Problem-specific examples can provide context without duplicating the core lesson.
