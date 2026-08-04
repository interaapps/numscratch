# Numscratch math engine

The math engine parses and incrementally evaluates line-based calculations. It does not use JavaScript `eval`.

## Collections

Lists use square brackets:

```text
expenses = [10, 20, 30]
divided = expenses / 5
sum divided
```

Named objects use a block. Properties are scoped to the object and can reference earlier or later sibling properties:

```text
accounts {
  checking = 1000 EUR
  brokerage = 500 EUR
}

sum accounts
accounts.checking + 500 EUR
```

Arithmetic between a collection and a scalar is applied element by element. Two lists must have the same length; two objects must have matching properties. Units, currencies, and dimension checks are preserved for every element.

## Collection helpers

Helpers support both prefix and call syntax, for example `sum expenses` and `sum(expenses)`.

| Helper | Result |
| --- | --- |
| `sum` | Sum of all values |
| `avg`, `mean` | Arithmetic mean |
| `min`, `max` | Smallest or largest value |
| `count` | Number of items or properties |
| `first`, `last` | First or last value |
| `values` | Object values as a list |

Changing one list or object property only invalidates that value, its containing collection, and nodes that depend on it.
