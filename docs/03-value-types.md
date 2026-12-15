## <a id="sec:valuetypes"></a>Value types and data model

FlatPPL has a small, fixed set of value types. This section defines what kinds of values
exist in the language, their invariants, and how they interact. It also defines tuples,
which bundle objects but are not values themselves. Operations on values
are documented in [built-in functions](07-functions.md#sec:functions).

### Scalar types

**Real.** Floating-point numbers like `3.14`, `-0.5`, `1e-3`.

**Integer.** Integer numbers like `42`, `0`, `-7`.

**Bool.** `true` or `false` (lowercase). In arithmetic contexts, `false` is promoted to zero
and `true` to one, permitting expressions such as `true + true`, `3 * false`, and `sum(mask)`
to count true entries. Conditional and logical constructs (`ifelse`, `land`, `lor`, `lnot`, `lxor`)
strictly require boolean arguments; zero and one are not implicitly converted to booleans.

**Complex.** A complex number. Constructed via `complex(re, im)` or via arithmetic with the imaginary
unit `im`:

```flatppl
z1 = complex(3.0, 2.0)
z2 = 3.0 + 2.0 * im           # equivalent
phase = cis(3 * pi / 4)       # unit-modulus complex from angle
```

When a real and a complex value meet in arithmetic, the real is promoted to complex with zero imaginary part.

**Scalar value categories and sets.** FlatPPL distinguishes boolean, integer, real, and complex scalar values operationally. In particular, conditionals and logical operators require boolean values. However, the predefined value sets satisfy the canonical inclusions `booleans` $\subset$ `integers` $\subset$ `reals`, and there is a canonical embedding of `reals` into `complexes`. Arithmetic may use these canonical embeddings implicitly where specified by the language. A real value `x` is not an element of `integers` automatically when of integral value, but must pass through an `integer(x)` call first.

### Predefined constants

| Name | Type | Description |
|---|---|---|
| `true`, `false` | Bool | Boolean constants |
| `inf` | Real | Positive infinity ($+\infty$). Used in `interval`, `extlinspace`, `truncate` |
| `pi` | Real | The mathematical constant $\pi \approx 3.14159\ldots$ |
| `im` | Complex | The imaginary unit $i$ ($i^2 = -1$). Equivalent to `complex(0.0, 1.0)` |
| `reals` | Set | The real numbers, with $\pm\infty$ admitted (see note below). Default support for `Lebesgue` |
| `posreals` | Set | The positive reals including $+\infty$: $(0, +\infty]$ |
| `nonnegreals` | Set | The non-negative reals including $+\infty$: $[0, +\infty]$ |
| `unitinterval` | Set | The unit interval $[0, 1]$ |
| `posintegers` | Set | The positive integers $\{1, 2, 3, \ldots\}$ |
| `nonnegintegers` | Set | The non-negative integers $\{0, 1, 2, \ldots\}$ |
| `integers` | Set | The set of all integers ($\mathbb{Z}$). Default support for `Counting` |
| `booleans` | Set | The set $\{\mathrm{false}, \mathrm{true}\}$ |
| `complexes` | Set | The set of all complex numbers ($\mathbb{C}$) |
| `rngstates` | Set | The set of RNG state values (algorithm-dependent opaque values) |
| `anything` | Set | Generic placeholder set for untyped interfaces (see [sets](#sets)) |

**Note on infinities.** `posreals`, `nonnegreals`, and `reals` admit `inf` (and, for
`reals`, `-inf`) as legal values. Strictly speaking, these are subsets of the extended
reals $\overline{\mathbb{R}} = \mathbb{R} \cup \{-\infty, +\infty\}$, not of
$\mathbb{R}$. This is a deliberate choice for compatibility with common numerical and statistical libraries.
When FlatPPL refers to `Lebesgue(support = reals)`, the reference measure is the
ordinary Lebesgue measure on the finite-real part; the points $\pm\infty$ carry zero
Lebesgue mass. Arithmetic on infinities follows IEEE 754 conventions.

The selector `all` and the hole token `_` are syntactic elements, not value constants;
they are documented in [calling conventions and anonymous functions](04-design.md#sec:calling-convention).

### Arrays

Arrays are fixed-size, ordered, n-dimensional collections of scalar values (real, integer,
boolean and complex values) or arrays.

Literal one-dimensional arrays are denoted as `[1.0, 2.0, 3.0]` and may contain arbitrary
valid FlatPPL expressions that evaluate to allowed element types (e.g. `[a, b, 2 * c]`).

One-dimensional arrays of scalars act as vectors for linear algebra
(see [built-in functions](07-functions.md#sec:functions)). In addition,
transposed vectors are a distinct type in FlatPPL (see
[linear algebra](07-functions.md#linear-algebra)). The term vector will
represent both non-transposed vectors (one-dimensional arrays) and transposed
vectors in the following, unless noted otherwise.

Vectors of vectors are not
interpreted as matrices implicitly, but can be turned into matrices explicitly
using `rowstack` or `colstack` (see [array operations](07-functions.md#array-and-table-operations)).

FlatPPL supports standard linear algebra operations (addition, multiplication) on
scalars, vectors, and matrices.

### <a id="sec:tuples"></a>Tuples

Some operations produce a single output that naturally groups several distinct
components — e.g. a kernel and its base measure together, or an updated RNG state
alongside a generated value. **Tuples** package such outputs as an ordered,
fixed-length bundle of FlatPPL objects.

The surface form `(a, b, c)` lowers to the built-in `tuple(a, b, c)`. Tuples must contain at
least two components, so `()`, `(x,)` are not allowed.
Tuple elements are accessed via `t[i]`, lowering to `get(t, i)`, with a positive
integer literal index (starting at 1). Decomposition as in `a, b, c = (...)` is positional.

**Tuples are objects, not values.** They have no `valueset`, are not drawn from
measures, and are not part of the measure algebra. Specifically:

- A tuple may not appear inside an array, record, or table, but may appear inside another tuple (tuples nest).
- `elementof(...)` and `external(...)` may not produce tuples.
- Measures, kernels, and likelihoods never use tuples as their domain.
- `==`/`equal` does not compare tuples.

**Tuples otherwise flow like other objects.** They may be bound to names, passed
to callables that accept them, returned from user-defined functions, and decomposed
or projected.

### Records

Records comprise ordered named fields, written as `record(name1=val1, name2=val2, ...)`. Field
values may be scalars, arrays, or records. Field access uses dot syntax:
`r.name1` (lowers to `get(r, "name1")`); nested fields chain, e.g. `r.a.b`. Field order is part of the record's identity:
`record(a=1, b=2)` and `record(b=2, a=1)` are distinct values. This is significant
for alignment with parameter spaces and for deterministic serialization.
Fields are accessed by name, not by position — `get(r, i)` is not supported to avoid
ambiguity with row indexing on tables.

The parenthesised form `(name1 = val1, name2 = val2, ...)` is equivalent and lowers to
the built-in `record(...)` (`base.record`, so a module binding named `record` does not
change its meaning). Inside the parentheses, `=` labels a field and creates no binding.
A single field is written `(name1 = val1)`. All entries are labelled: `(a, b)` is a
[tuple](#sec:tuples), and there is no empty form. This is the named-tuple syntax of
Julia, except that a single field needs no trailing comma.

### Presets

Presets are global fixed records and sets that hint suitable parameter/input
values and value domains to FlatPPL tooling. Presets are advisory and not tied
to a particular function, kernel, or likelihood. It is up to users and tooling
to pair presets with compatible interfaces and decide how to use them, for
example as reference points, starting values for optimizers, value ranges for
optimization or plotting, etc.

**Preset points.** Any literal (or fixed, in general) global binding
`some_name = record(name1=val1, name2=val2, ...)` can be interpreted as a
possibly suitable input for functions, kernels and likelihoods that have
inputs/parameters with these names and shapes or that take a record of this
shape as an input. Tooling may offer such preset points to users to choose
from.

Values in a preset record that are wrapped in `fixed(...)` indicate that these
values should be held constant while others are varied, e.g. during
optimization. `fixed(x)` is semantically identical to `identity(x)` during
FlatPPL code evaluation, it is merely a hint to tooling. The hint is only
meaningful when `fixed(...)` appears directly as a preset-record field value.

For example:

```flatppl
L_init = record(a = 2.0, b = [4, 5, 6], c = fixed(8.0))
```

**Preset domains.** Any literal/fixed global binding like
`some_name = cartprod(name1=some_set, name2=some_other_set, ...)` can be
interpreted as a possibly suitable domain for input/parameter-compatible
functions, kernels and likelihoods. Like with preset points, tooling may offer
such preset domains to users to choose from.

For example:

```flatppl
L_domain = cartprod(a = interval(0, 5), b = cartpow(interval(-10, 10), 3), c = interval(0, 20))
```

### Tables

Tables are datasets that consist of named columns. All columns must have the same
length (row count). Each column is a vector or a table; a vector column's elements may
themselves be arrays (e.g. a 3-vector per entry). A column may not itself be a
higher-dimensional array, as this would require a leading-axis convention for row
iteration and broadcasting, which FlatPPL intentionally avoids.
Each row of a table is a record; if some columns of the table are tables themselves,
the corresponding entries of the row records are records themselves.

Tables are constructed from columns via `table(col1 = [...], col2 = [...])`:

```flatppl
events = table(mass = [1.1, 1.2, 1.3], pt = [45.2, 32.1, 67.8])
```

Implementations may choose whichever table realization and memory
layout they prefer, also on a case-by-case basis.

Tables can also be constructed from records of equal-length vectors via `table(r)` and converted
to such records via `record(t)`.

**Indexing.** Tables support both column and row access:

- Column access by field name: `t.colname`, equivalent to `get(t, "colname")`, returns the column
  with that name as a vector or table.
- Row access by integer index: `t[i]`, equivalent to `get(t, i)`, returns the `i`-th row as a record (`i` starts at 1).

`lengthof(t)` returns the number of table rows.

**Broadcasting.** `broadcast` traverses a table row-wise; see
[broadcasting](04-design.md#sec:broadcasting).

**Data carriers by model shape.** FlatPPL uses ordinary values as data carriers:

- **Single scalar datum** → scalar value
- **Single structured datum** → record or array
- **Unbinned scalar event sample** → plain array
- **Unbinned multivariate event sample** → table
- **Binned count data** → plain count array

### Sets

FlatPPL has a limited notion of sets, used to specify input domains, supports, truncation
regions, and analysis regions. The predefined sets are:

- `reals`<a id="reals"></a> — $\overline{\mathbb{R}}$, the extended real numbers ($\pm\infty$ admitted).
- `posreals`<a id="posreals"></a> — $(0, +\infty]$, the positive reals including $+\infty$.
- `nonnegreals`<a id="nonnegreals"></a> — $[0, +\infty]$, the non-negative reals including $+\infty$.
- `unitinterval`<a id="unitinterval"></a> — $[0, 1]$, the unit interval.
- `posintegers` — $\{1, 2, 3, \ldots\}$, the positive integers.
- `nonnegintegers` — $\{0, 1, 2, \ldots\}$, the non-negative integers.
- `integers` — $\mathbb{Z}$, the set of all integers.
- `booleans` — $\{\mathrm{false}, \mathrm{true}\}$.
- `complexes` — $\mathbb{C}$, the set of all complex numbers.
- `anything` — a broad placeholder set for generic interfaces (e.g., anonymous functions
  via holes). Not formally the union of all other sets; it signals that no specific type
  constraint is imposed.
- `rngstates` — the set of RNG state values; members are algorithm-dependent opaque
  values (see [random number generation](07-functions.md#sec:random)).

Additional sets may be constructed using the following language constructs:

**Interval.** `interval(lo, hi)`<a id="interval"></a> denotes the closed interval $[lo, hi]$.

**Cartesian product.** `cartprod(S1, S2, ...)`<a id="cartprod"></a> produces a Cartesian product of sets `S1`, `S2`, etc., mirroring `joint(M1, M2, ...)` for measures. Each member is the `cat` of one element per component set (so vector components concatenate). The resulting
set is a set of arrays, not a set of tuples. The element type is the common type of the component element types. For example, `cartprod(reals, posreals)` is the set of 2-element arrays `[a, b]` with `a` in $\mathbb{R}$ and `b` in $(0, +\infty]$, and `cartprod(reals, integers)` is the set of real 2-vectors `[a, b]` with `a` in $\mathbb{R}$ and `b` in $\mathbb{Z}$ — real-valued since `integers` $\subset$ `reals`, with the second element restricted to integers.

The keyword form `cartprod(a = S1, b = S2, ...)` produces a set of records with
field `a` in `S1`, field `b` in `S2`, etc., mirroring `joint(a = M1, b = M2, ...)`.

**Cartesian power.** `cartpow(S, size)`<a id="cartpow"></a> produces the Cartesian power of `S`
with shape `size`, mirroring `iid(M, size)` for measures. `size` is a
positive integer (1-D) or a vector of positive integers (multi-axis). For example,
`cartpow(reals, 3)` represents $\mathbb{R}^3$ and `cartpow(reals, [3, 3])`
the set of $3 \times 3$ real matrices. When `S` is a record set, the power is
the set of tables with those columns: `cartpow(cartprod(a = reals, b = posreals), n)`
is the set of `n`-row tables.

**Standard simplex.** `stdsimplex(n)`<a id="stdsimplex"></a> denotes the standard $(n{-}1)$-dimensional probability
simplex $\Delta_{n-1} = \{x \in \mathbb{R}^n : x_i \geq 0,\; \sum_i x_i = 1\}$.
`Lebesgue(support = stdsimplex(n))` is the $(n{-}1)$-dimensional coordinate Lebesgue
measure on the simplex: the image of $dx_1 \cdots dx_{n-1}$ under the chart that appends
$x_n = 1 - \sum_{i<n} x_i$ (dropping any other coordinate gives the same measure). It
assigns zero mass to sets that do not intersect the simplex. It is not the surface
(Hausdorff) measure of the embedded simplex, which is larger by the factor $\sqrt{n}$.

**Ordered vectors.** `ordered(n)`<a id="ordered"></a> denotes the set of strictly increasing real $n$-vectors
$\{x \in \mathbb{R}^n : x_1 < x_2 < \cdots < x_n\}$, an open full-dimensional subset of
$\mathbb{R}^n$. `Lebesgue(support = ordered(n))` is the ordinary Lebesgue measure on
$\mathbb{R}^n$ restricted to that set. 

**Zero-sum vectors.** `zerosum(n)`<a id="zerosum"></a> denotes the real $n$-vectors with components summing to
zero, $\{x \in \mathbb{R}^n : \sum_i x_i = 0\}$. `Lebesgue(support = zerosum(n))` is the
coordinate Lebesgue measure of the $n{-}1$ free coordinates, as for `stdsimplex(n)`.

**Positive ordered vectors.** For a positive integer $n$,
`posordered(n)`<a id="posordered"></a> restricts
[`ordered(n)`](#ordered) to $x_1 > 0$, with the same reference measure.

**Matrix sets.** For a positive integer $n$, the following sets contain real
$n \times n$ matrices. [`Lebesgue`](06-measure-algebra.md#lebesgue) uses the
listed entries as coordinates, counting each free entry once.

| Set | Members | Free entries |
|---|---|---|
| `posdef(n)`<a id="posdef"></a> | Symmetric positive definite matrices | Lower triangle including the diagonal |
| `corrmatrix(n)`<a id="corrmatrix"></a> | Members of `posdef(n)` with unit diagonal | Strict lower triangle |
| `corrcholesky(n)`<a id="corrcholesky"></a> | Lower triangular matrices with positive diagonal and unit row norms | Strict lower triangle |

Write $V_j = \pi^{j/2}/\Gamma(1+j/2)$ for the volume of the Euclidean unit
$j$-ball, with $V_0 = 1$. The volume of `corrcholesky(n)` is
$\prod_{i=2}^n V_{i-1}$, since each row ranges over a ball. The map
$B \mapsto BB^\top$ onto `corrmatrix(n)` has Jacobian
$\prod_{i=1}^n B_{ii}^{n-i}$ in these coordinates. The volume of
`corrmatrix(n)` is $\prod_{i=2}^n (V_{n-1}/V_{n-i})$.
For $n=1$ both sets consist of the unit matrix with mass one.

The [`geometry` module](09-standard-modules.md#geometry-sets) provides sets
of directions, points in a ball, rotations and orthonormal frames.

`relabel` applies to set products in the same way as to measures
(see [interface adaptation](04-design.md#interface-adaptation)).

**Sets that govern values.** `valueset(x)` returns the canonical value set associated with node `x`:

- For `x = elementof(S)`, `valueset(x)` is `S`.
- For `x = draw(M)`, `valueset(x)` is the measurable set of `M`.
- For deterministically computed nodes, `valueset(x)` returns a conservative superset
  of the values that `x` can take (since the exact set is often not tractable).

Note: `valueset` is a low-level language construct used when lowering `functionof` or `kernelof` with boundary inputs. User-level code should typically use `elementof(...)` and specify sets explicitly.

#### <a id="sec:standard-charts"></a>Standard unconstraining charts

Standard charts map $u \in \mathbb{R}^d$ to finite members $x = T(u)$
of the set. A chart may exclude specified sets of measure zero in the
unconstrained coordinates or in the target reference measure.
Standard charts are optional. Inference methods may use other charts.
The forward log-volume $L(u)$ uses [the set's reference measure](06-measure-algebra.md#lebesgue)
and the [bijection convention](06-measure-algebra.md#bijection), giving the unconstrained
log-density $\log p(T(u)) + L(u)$. Write $\sigma(u) = 1/(1 + e^{-u})$ and
$\operatorname{logit}(p) = \log(p/(1-p))$.

| Set | $d$ | Constrain $T(u)$ | Unconstrain $T^{-1}(x)$ | $L(u)$ |
|---|---|---|---|---|
| [`reals`](#reals), [`interval(-inf, inf)`](#interval) | $1$ | $u$ | $x$ | $0$ |
| [`posreals`](#posreals), [`nonnegreals`](#nonnegreals) | $1$ | $e^u$ | $\log x$ | $u$ |
| [`interval(a, inf)`](#interval), finite $a$ | $1$ | $a + e^u$ | $\log(x-a)$ | $u$ |
| [`interval(-inf, b)`](#interval), finite $b$ | $1$ | $b - e^u$ | $\log(b-x)$ | $u$ |
| [`interval(a, b)`](#interval), finite $a < b$ | $1$ | $a + (b-a)\sigma(u)$ | $\operatorname{logit}((x-a)/(b-a))$ | $\log(b-a) + \log\sigma(u) + \log\sigma(-u)$ |
| [`ordered(n)`](#ordered), $n \geq 1$ | $n$ | $x_1 = u_1$, $x_i = x_{i-1} + e^{u_i}$ for $i \geq 2$ | $u_1 = x_1$, $u_i = \log(x_i-x_{i-1})$ for $i \geq 2$ | $\sum_{i=2}^n u_i$ |
| [`zerosum(n)`](#zerosum), $n \geq 2$ | $n-1$ | $(u_1, \ldots, u_{n-1}, -\sum_{i=1}^{n-1}u_i)$ | $(x_1, \ldots, x_{n-1})$ | $0$ |

[`unitinterval`](#unitinterval) uses the chart for [`interval(0, 1)`](#interval).

For [`stdsimplex(n)`](#stdsimplex), $n \geq 2$, the standard chart is centered stick-breaking
with $d = n-1$. For $1 \leq i < n$, let
$v_i = \sigma(u_i - \log(n-i))$ and $r_i = \prod_{j<i}(1-v_j)$. Then

$$
x_i = r_i v_i, \qquad x_n = \prod_{j=1}^{n-1}(1-v_j), \qquad
u_i = \log\!\left(\frac{x_i}{\sum_{j=i+1}^n x_j}\right) + \log(n-i),
$$
$$
L(u) = \sum_{i=1}^{n-1}\bigl[\log v_i + (n-i)\log(1-v_i)\bigr].
$$

For [`posordered(n)`](#posordered), take $x_0=0$ and $x_i=x_{i-1}+e^{u_i}$
for $1\le i\le n$. Then $u_i=\log(x_i-x_{i-1})$ and $L(u)=\sum_i u_i$.

The matrix charts take one coordinate per free entry in row order.
For [`posdef(n)`](#posdef), form a lower triangular matrix $B$ with
$B_{ii}=\exp(u_{ii})$ and $B_{ij}=u_{ij}$ for $j<i$. Then
$$
T(u)=BB^\top,\qquad L(u)=n\log 2+\sum_{i=1}^n (n+2-i)u_{ii}.
$$
The inverse takes the lower Cholesky factor and logs its diagonal.

For [`corrcholesky(n)`](#corrcholesky) and [`corrmatrix(n)`](#corrmatrix),
$n\ge 2$, set $r_{ij}=\prod_{h<j}\operatorname{sech}(u_{ih})$.
Form the lower triangular matrix $B$ with $B_{ii}=r_{ii}$ and
$B_{ij}=r_{ij}\tanh(u_{ij})$ for $j<i$. The two charts give
$$
\begin{aligned}
T(u)&=B,       & L(u)&=\sum_{j<i}(i+1-j)\log\operatorname{sech}(u_{ij}),\\
T(u)&=BB^\top, & L(u)&=\sum_{j<i}(n+1-j)\log\operatorname{sech}(u_{ij}),
\end{aligned}
$$
respectively. In the second case recover $B$ by lower Cholesky factorization.
In both cases $u_{ij}=\operatorname{asinh}(B_{ij}/\sqrt{\sum_{h=j+1}^{i}B_{ih}^2})$.

[Cartesian powers](#cartpow) and [products](#cartprod) apply the component charts independently,
preserving the array or record structure. Free dimensions and log-volumes add.
See the [geometric charts](09-standard-modules.md#geometry-charts) for the
sets in `geometry`. No standard chart is specified for other sets.
Endpoints of intervals, simplex faces and the surface of a closed ball
have no finite unconstrained image under their respective charts.
Implementations may choose a clipping policy separately.

### Beyond values

Measures, likelihood objects, functions, and [tuples](#sec:tuples) are also first-class objects in
FlatPPL — they can be bound to names, passed to combinators, and referenced by other
bindings. However, they are not value types: they may not appear inside arrays, records,
or tables. Modules are namespace references rather than computational objects; they may
be bound to names but cannot be passed as arguments or stored in containers. See
[core concepts](02-overview.md#core-concepts) for details.
