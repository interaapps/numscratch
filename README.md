# Numscratch

Numscratch is a text-based calculator that keeps expressions on the left and their results on the right. It combines the speed of a scratchpad with variables, units, currencies, dates, functions, and structured data.

The editor includes syntax highlighting, contextual autocompletion, slash commands, and a shared line highlight between expressions and results. Its calculation engine tracks dependencies between lines and only reevaluates values affected by a change.

## Features

- Arithmetic expressions with operator precedence, parentheses, and powers
- Variables and user-defined functions
- Metric and imperial units, including compound units such as `km/h`
- Currency values and conversions using symbols or ISO codes
- Unit, currency, and duration conversions with `to`
- Date and time calculations
- Lists and named objects with property access
- Collection helpers such as `sum`, `avg`, `min`, `max`, and `count`
- Continuation lines that begin with an operator
- Syntax highlighting and context-aware autocompletion
- Slash commands such as `/sumAbove`
- Incremental evaluation based on a dependency graph

## Example

```text
a = 100
b = 50

a - b
* 5

distance = 100 km
distanceInMiles = distance to miles

accounts {
  checking = 1000 EUR
  brokerage = 500 EUR
}

sum accounts
accounts.checking + 500 EUR

expenses = [10, 20, 30]
averageExpense = avg expenses
divided = expenses / 5
sum divided

f(x) = 10 * x
f(5)

today + 30 days
2026-08-03 - 2026-06-01
1 month to days
```

## Project structure

Numscratch is a pnpm workspace containing two packages:

```text
packages/
  frontend/     Vue application and MathEditor UI
  math-engine/  Parser, evaluator, formatter, language support, and dependency graph
```

The math engine does not use JavaScript `eval`. It is kept separate from the UI so it can be tested and reused independently.

## Requirements

- Node.js `^22.18.0` or `>=24.12.0`
- pnpm `^11.1.2`

## Getting started

Install the workspace dependencies:

```sh
pnpm install
```

Start the development server:

```sh
pnpm --filter frontend dev
```

Vite prints the local URL when the server is ready.

## Validation

Run the frontend checks and production build:

```sh
pnpm --filter frontend lint
pnpm --filter frontend type-check
pnpm --filter frontend build
```

Run the math engine checks:

```sh
pnpm --filter @numscratch/math-engine type-check
pnpm --filter @numscratch/math-engine test
```

## Math engine

The engine parses a document line by line, records references between declarations and expressions, and caches evaluation results. When the source changes, it invalidates only the changed nodes and their dependents instead of recalculating the entire document.

More syntax and collection details are available in the [math engine documentation](packages/math-engine/README.md).

## Current status

Numscratch is under active development. Currency conversion uses the rates supplied to the engine, or its built-in deterministic defaults; it does not fetch live exchange rates.
