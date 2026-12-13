# Problem Connections

> Plan for connecting a problem to the smaller concepts and subproblems that help a learner solve it.

## Goal

Help learners understand the pieces of a problem and find focused explanations or practice for ideas they have not learned yet.

## Learner entry point

Offer an optional **“What do I need first?”** link from the main problem. The map is hidden until requested. When opened, it shows:

- the concepts and smaller problem-solving steps used by the problem;
- how those parts may fit together;
- what the learner may want to know first;
- links to learn, explore, or solve relevant concepts and subproblems.

The learner chooses whether to use the map. It is supportive guidance, not a required prerequisite or test gate. Make it easy to return to the main problem after exploring a branch.

## Example: reverse an integer

Reversing `123` to get `321` can involve several smaller ideas, depending on the solution. One learner-derived approach uses `math.log10` to determine the highest decimal place of the remaining number:

```python
import math

n = int(input("Enter an integer: "))
reverse = 0

while n != 0:
    log_ = int(math.log10(n))
    last_dig = n % 10
    reverse += last_dig * (10 ** log_)
    n //= 10

print(f"Reversed number = {reverse}")
```

For positive `n`, `int(math.log10(n))` gives the exponent of the highest power of ten in the current number. For example, for `123`, the exponent is `2`, so the last digit `3` is placed at `3 * 10**2`. The loop then repeats with `12` and `1`.

This route points to a useful smaller question: **How do we find a number's digit count or highest decimal place?** For a positive integer, the highest-place exponent is the digit count minus one. It also uses:

- getting the last digit of a number;
- removing the last digit;
- repeating steps with a loop;
- building the result one digit at a time;
- reasoning about integer division and remainders.

These are candidate concept links, not a finalized decomposition. Another common route builds the answer with `reverse = reverse * 10 + last_digit`. Different valid solutions may use different techniques, so connections should distinguish the idea being practiced from a particular algorithm. This example's logarithm route assumes positive input; behavior for zero and negative values needs a separate decision if those inputs are included.

## Possible relationship types

- **Uses:** A problem uses an idea.
- **Prerequisite:** Learning an idea first may help with a problem.
- **Related practice:** Another problem gives practice with a similar idea.
- **Breakdown:** A focused subproblem isolates one part of the larger problem.
- **Alternative approach:** Another valid way to solve the same problem, with its own supporting ideas.

These labels are a starting suggestion; the first version may need fewer relationship types.

## Chosen map behavior

- On request, start with a readable flow of the needed ideas and their relationships.
- Let the learner request a clearer step-by-step explanation of the solution flow; do not show that detail automatically.
- Let the learner open a concept or subproblem for an explanation, an interactive exploration, or practice.
- Reuse the core concept lesson from the separate Learning section; add examples connected to the current problem where helpful.
- Keep alternate solution routes possible; a map should describe one useful route or shared building blocks without implying it is the sole valid solution.
- **Open:** Decide how the learner requests the clearer explanation and how alternate routes appear.

## Reusability

Represent concepts and problem links in a way that can be reused by both the problem workspace and the separate learning path. The data model and UI are **Open** until example content is agreed.

## Open questions

- Should subproblems be separate exercises, guided checkpoints inside a problem, or both?
- How should learners explore multiple valid solution strategies?
- Which relationships are useful without overwhelming a beginner?
- Should a subproblem like digit counting be completed before the main problem, or offered as optional help during it?
