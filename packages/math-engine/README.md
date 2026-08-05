# Numscratch math engine

The math engine parses and incrementally evaluates line-based calculations. It does not use JavaScript `eval`.

## Number literals

Decimal, binary, and hexadecimal numbers can be mixed in the same expression. Binary literals use `0b`; hexadecimal literals use `0x`. Prefixes are case-insensitive, and `_` separators are allowed between digits:

```text
0b1010 + 5              # 15
0xFF                    # 255
and(0b1100, 0b1010)     # 8
0xFF_FF                 # 65,535
```

Like decimal literals, based literals can be written directly before a unit, for example `0b10kg`.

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

## Scientific functions

The built-in scientific calculator functions also work with lists where a unary operation makes sense.

| Category | Functions |
| --- | --- |
| Powers and roots | `sqrt`, `cbrt`, `root`, `square`, `cube`, `pow`, `pow2`, `pow10`, `exp2`, `inv` |
| Trigonometry | `sin`, `cos`, `tan`, `sec`, `csc`, `cot`, inverse variants, `atan2`, `sinc`, `versin`, `coversin`, `haversin`, `exsec`, `excsc` |
| Hyperbolic | `sinh`, `cosh`, `tanh`, `asinh`, `acosh`, `atanh` |
| Logarithms and exponentials | `ln`, `log`, `log10`, `log2`, `log1p`, `logBase`, `ilogb`, `exp`, `expm1` |
| Rounding and ranges | `round`, `floor`, `ceil`, `trunc`, `roundTo`, `floorTo`, `ceilTo`, `significant`, `precision`, `abs`, `sign`, `min`, `max`, `clamp` |
| Number theory and combinatorics | `gcd`, `lcm`, `mod`, `modPositive`, prime helpers, divisor helpers, `totient`, `mobius`, `factorial`, `comb`/`nCr`, `perm`/`nPr` |
| Geometry and vectors | `hypot` and the geometry helpers below |

Angles without a unit are interpreted as radians. Explicit units make calculator expressions unambiguous:

```text
sin(90 deg)             # 1
atan2(1, 1) to deg      # 45 deg
root(81, 4)             # 3
hypot(3 m, 4 m)         # 5 m
comb(52, 5)             # 2,598,960
```

## Statistics and random values

Statistics consume lists. Population and sample variants are explicit:

```text
median([1, 3, 8, 10])
variance([1, 2, 3])
sampleStddev([1, 2, 3])
percentile([10, 20, 30, 40], 75)
correlation([1, 2, 3], [2, 4, 6])
weightedMean([10, 20], [1, 3])
```

Available helpers include `median`, `mode`, population and sample variance/standard deviation, `range`, quartiles, IQR, percentiles, quantiles, z-scores, covariance, correlation, geometric/harmonic/weighted means, RMS, and median absolute deviation.

`random`, `randomInt`, `randomFloat`, `choice`, `shuffle`, and `sample` use the platform random-number generator. An unchanged cached line retains its value; editing that line evaluates it again.

## Fractions and complex numbers

Fractions are reduced automatically and remain exact during basic fraction arithmetic:

```text
fraction(1, 2) + fraction(1, 3)  # 5/6
decimalToFraction(0.125)         # 1/8
mixedFraction(fraction(7, 3))    # [2, 1/3]
```

Complex values can be created in rectangular or polar form. Use `real`, `imag`, `conj`, `arg`, and `complexAbs` to inspect them:

```text
z = rect(3, 4)
conj(z)                   # 3 - 4i
complexAbs(z)             # 5
arg(z) to deg
```

## Polynomials and numerical analysis

Polynomial coefficients are ordered from the highest power to the constant term. Root solvers may return complex values:

```text
evaluatePolynomial([1, 0, -4], 3)
quadratic(1, 0, -4)
roots([1, 0, -4])
```

Numerical helpers accept a user-defined single-argument function:

```text
f(x) = x^2 - 4
derivative(f, 3)
integral(f, 0, 2)
newton(f, 3)
bisect(f, 0, 3)
secant(f, 0, 3)
limit(f, 2)
```

`integrate` aliases `integral`; `solve(function, guess)` aliases Newton's method, while `solve(coefficients)` aliases polynomial roots.

## Geometry helpers

| Helper | Result |
| --- | --- |
| `area(width, height)` | Rectangle area |
| `squareArea(side)` | Square area |
| `triangleArea(base, height)` | Triangle area |
| `circleArea(radius)` | Circle area |
| `ellipseArea(a, b)` | Ellipse area |
| `trapezoidArea(a, b, height)` | Trapezoid area |
| `sectorArea(radius, angle)` | Circular sector area |
| `polygonArea(points)` | Polygon area using `[x, y]` points |
| `perimeter(width, height)` | Rectangle perimeter |
| `circumference(radius)` | Circle circumference |
| `volume(length, width, height)` | Cuboid volume |
| `sphereVolume(radius)` | Sphere volume |
| `cylinderVolume(radius, height)` | Cylinder volume |
| `coneVolume(radius, height)` | Cone volume |
| `pyramidVolume(baseArea, height)` | Pyramid volume |
| `prismVolume(baseArea, length)` | Prism volume |

Vectors are lists and matrices are nested lists. Helpers include distances, midpoint and coordinate conversions; `dot`, `cross`, `magnitude`, `normalize`, `angleBetween`, and `projection`; and `det`, `transpose`, `inverseMatrix`, `trace`, `rank`, `identity`, and matrix arithmetic.

The constants `tau`, `phi`, `sqrt2`, `sqrt1_2`, `ln2`, `ln10`, `log2e`, and `log10e` are available alongside `pi` and `e`.
