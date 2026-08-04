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

## Currency arithmetic

For addition and subtraction, plain numbers are interpreted as amounts in the first currency in the expression. Later currencies are converted to that currency using the current exchange rates:

```text
10 EUR + 5       # 15 EUR
10 EUR + 5 USD   # Result in EUR
5 + 10 EUR       # 15 EUR
```

Numbers with physical units are never treated as currency amounts.

## Units and derived dimensions

Units are represented as composable dimensions rather than a fixed list of special-case combinations. Multiplication and division therefore preserve the units selected by the input:

```text
distance = 450 km
time = 4.5 h
distance / time          # 100 km/h

download = 20 GB
speed = 100 Mbps
download / speed         # 26 min 40 sec

voltage = 230 V
current = 10 A
voltage * current        # 2.3 kW

hosting = 120 EUR/month
hosting to USD/year
```

Supported categories include length, area, volume, mass, time, speed, data and data rates, temperature, angles, frequency, electric current, voltage, resistance, charge, power, energy, and pressure. Decimal and binary data units remain case-sensitive: `MB` is a megabyte while `Mb` is a megabit.

Temperature values support `C`, `F`, `K`, `°C`, and `°F`. Trigonometric functions accept both angle units and unitless radians.

## Geometry helpers

| Helper | Result |
| --- | --- |
| `area(width, height)` | Rectangle area |
| `squareArea(side)` | Square area |
| `triangleArea(base, height)` | Triangle area |
| `circleArea(radius)` | Circle area |
| `perimeter(width, height)` | Rectangle perimeter |
| `circumference(radius)` | Circle circumference |
| `volume(length, width, height)` | Cuboid volume |
| `sphereVolume(radius)` | Sphere volume |
| `cylinderVolume(radius, height)` | Cylinder volume |
