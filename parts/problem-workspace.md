# Problem Workspace

> Part plan for the screen where a learner understands a problem, explores it, and writes code.

## Goal

Bring the problem statement, a code-writing area, and an interactive model together so learners can connect what they see to what their code should do.

The learner first sees a short guided introduction. After that, the lesson remains available alongside the combined workspace.

## Draft components

- **Problem statement:** Describe the task, inputs, expected output, constraints, and examples in clear language.
- **Interactive playground:** Let learners vary inputs and observe the concept or output. For a vector example, changing `x` and `y` could update a graphical vector and its magnitude.
- **Code editor:** Let learners write and run a solution.
- **Feedback:** Help learners understand whether their code works and what to consider next.

The first supported language is Python. The initial working screen combines the problem, guided lesson, CodeMirror editor, output panel, and a number-reversal playground. Rust serves the app and checks solutions through Wasmer's Python WASI package. The initial judge reports visible case outputs and keeps hidden inputs/expected values out of the browser UI.

## Interaction principles

- Keep the relationship between playground inputs and the problem's inputs understandable.
- Make it easy to try multiple values, not only the provided examples.
- Help learners see how the behavior in the playground relates to the code they write.
- Keep the statement available while they work.

## Reusability

Aim for a workspace that can host different problem content and concept-specific playgrounds. The boundary between reusable workspace UI and custom visualization per concept is **Open**.

The current first slice is content-driven through `content/problems/reverse-integer.json`. It is a starting pattern, not yet a generalized problem authoring system.

## Open questions

- Should the playground update from the learner's code, or should it be a separate model of the concept?
- Should the learner be able to edit playground inputs, code, or both at once?
- What is the smallest useful editor and code-running experience for the beta?
- How should tests and hints be shown?
- Which additional problem formats should the harness support beyond stdin/stdout?

## Resources and assets

- Required assets: **Open**, likely concept-specific diagrams or visualizations.
- Resource paths and code organization: **Open** until the project structure and stack are decided.
