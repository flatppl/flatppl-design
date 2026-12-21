## <a id="sec:measure-algebra"></a>Measure algebra and analysis

This section documents the measure-level operations that form the compositional core of
FlatPPL.

### Measure-theoretic foundations

A **measurable space** is a pair $(X, \Sigma_X)$ of a set and a $\sigma$-algebra. All
spaces arising in FlatPPL are standard Borel spaces ($\mathbb{R}$, $\mathbb{Z}$, and
finite products thereof), where the $\sigma$-algebra is the standard Borel
$\sigma$-algebra and can be left implicit. A **measure** on $X$ is a $\sigma$-additive
function $\mu: \Sigma_X \to [0, \infty]$. A **probability measure** has $\mu(X) = 1$.
All measures in FlatPPL are **s-finite** (countable sums of finite measures), and all
densities take values in $[0, \infty]$. The class is s-finite rather than
$\sigma$-finite because the measure algebra is not closed in the smaller class:
`pushfwd(x -> 0, Lebesgue(support = reals))` is $\infty \cdot \delta_0$, which is
s-finite but not $\sigma$-finite, whereas s-finite kernels are closed under composition
and satisfy Fubini ([Staton, 2017](17-references.md#staton2017)), so product,
marginalization, and kernel composition operations are well-defined throughout.
Reference measures, against which densities are taken, are $\sigma$-finite, so the
Radon-Nikodym theorem applies whenever a measure is absolutely continuous with respect
to its reference measure (so densities exist). $\sigma$-finiteness is not a blanket
property of FlatPPL measures. [`disintegrate`](#disintegrate), also used to define
[`restrict`](#restrict), requires a $\sigma$-finite marginal
on the conditioning coordinates (see [structural disintegration](#structural-disintegration)).
In the rest of this document, "measure" means "s-finite measure."

A **transition kernel** (or **kernel**) from $X$ to $Y$ is a measurable function
$\kappa: X \to M(Y)$, where $M(Y)$ is the space of measures on $Y$. When each
$\kappa(x, \cdot)$ is a probability measure, the kernel is called a **Markov kernel**.
In FlatPPL, kernels are represented as functions that map value points to measures.

The classical Giry monad ([Giry, 1982](17-references.md#giry1982)) operates on probability measures, which are normalized. FlatPPL extends this to s-finite measures in general, e.g. to represent non-normalized posteriors and intensity measures. [Staton et al. (2016)](17-references.md#staton2016) and [Staton (2017)](17-references.md#staton2017) provide the formal basis for this extension.

**Density convention.** Densities use the reference measure of the set or
distribution. The defaults are Lebesgue measure for continuous variates and
counting measure for discrete variates. Densities of a kernel $\kappa(\theta)$
require a common reference measure independent of $\theta$.

**Singular laws.** A law has no density with respect to a reference measure
unless it is absolutely continuous with respect to that measure. Deterministic
dependence between discrete variates does not prevent a density with respect to
product counting measure. When no density exists, a density query is a static
error where detectable, and otherwise refused by the engine. Sampling remains
well-defined.

**Reference measure for product measures.** Products such as `joint(M1, M2, ...)`,
`iid(M, size)` and `jointchain(M, K1, ...)` use the product $R=\bigotimes_j R_j$
of the full component references $R_j$. The joint density against $R$ is the
product of the component densities. Mixed continuous-discrete
joints are handled uniformly under this rule: e.g. `joint(c = Normal(mu = 0, sigma = 1), k = Poisson(rate = 3))` has
reference measure $\mathrm{Lebesgue}(\mathbb{R}) \otimes \mathrm{Counting}(\mathbb{Z})$
on $\mathbb{R} \times \mathbb{Z}$, with joint density $\phi(c;\,0,1) \cdot
\mathrm{Pois}(k;\,3)$ at $(c, k)$.

**Normalization convention.** Normalization is always explicit in FlatPPL. Built-in
distribution/measure constructors do not normalize their inputs. Measure-algebra
operations preserve the mass specified by their definitions; only `normalize`
and `tilt` request normalization.

### The measure monad

The Giry-style measure monad is defined by two operations:

- **Unit**: $\eta_X(x) = \delta_x$ (Dirac measure at $x$). In FlatPPL: `Dirac(value = v)`.
- **Bind**: $(\nu \mathbin{\texttt{>>=}} \kappa)(B) = \int_X \kappa(x)(B)\, d\nu(x)$. In FlatPPL: `kchain(M, K)`.

### Fundamental measures and measure algebra

#### Fundamental measures

| Construct | Arguments | Description |
|---|---|---|
| [`Lebesgue`](#lebesgue) | `support` | canonical continuous reference measure on `support` |
| [`Counting`](#counting) | `support` | counting measure on integers, restricted to `support`; discrete reference |
| [`Dirac`](#dirac) | `value` | point-mass probability measure at `value` (monad unit) |

FlatPPL provides three fundamental measures: the reference measures `Lebesgue` and
`Counting`, and the point-mass measure `Dirac`.

- `Lebesgue(support = S)`<a id="lebesgue"></a> — the canonical continuous reference measure on
  the support set `S`, restricted to `S`. For full-dimensional subsets of
  Euclidean or product spaces this is the ordinary Lebesgue measure on the
  ambient space. For lower-dimensional embedded affine sets such as
  `stdsimplex(n)` and `zerosum(n)`, it is the coordinate Lebesgue measure of
  the set's free coordinates (see [sets](03-value-types.md#sets)), not its
  surface area.

  `S` may be any FlatPPL set: one-dimensional
  (e.g. `reals`, `interval(0, 1)`, `posreals`), a Cartesian power
  (e.g. `cartpow(reals, n)`), a
  record-structured product (e.g. `cartprod(a = reals, b = posreals)`), a
  lower-dimensional embedded set (e.g. `stdsimplex(n)`) and so on (see
  [sets](03-value-types.md#sets)).
  
  `iid(Lebesgue(reals), n)` is equivalent to `Lebesgue(cartpow(reals, n))`.
- `Counting(support = S)`<a id="counting"></a> — the counting measure on $\mathbb{Z}$, restricted to support
  `S`. Mass 1 at every integer in `S`. Reference measure for all discrete distributions.
- `Dirac(value = v)`<a id="dirac"></a> — point-mass probability measure at `v` for any variate type.

The predefined constants `reals` (equivalent to `interval(-inf, inf)`) and `integers`
(the set of all integers) serve as the default supports for the Lebesgue and counting
measures respectively. The `support` parameter specifies where the measure is nonzero; density is zero outside.
Measure algebra operations require their operands to share the same variate space
(same type and dimension).

**Uniform kernel extension.** Mathematically, a measure is equivalent to a
transition kernel with an empty first argument. So in FlatPPL, we unify measures
and kernels and identify measures with nullary kernels. Measure algebra operations
accept both kernels in general and measures as a (very important) special case
of kernels. On a kernel, the operation applies to the output measure at each input point:

- `pushfwd(f, K)` denotes $\theta \mapsto \mathrm{pushfwd}(f, \kappa(\theta))$
- `weighted(w, K)` denotes $\theta \mapsto \mathrm{weighted}(w, \kappa(\theta))$

This applies to all measure-to-measure operations except `jointchain` and `kchain`, which
require non-nullary kernels in all but the first argument
(see [dependent composition](#dependent-composition)).

**Operations that map measures to values**, like `totalmass`, `densityof`, and `logdensityof`, require
closed measures (i.e. nullary kernels) as inputs. `densityof(M, x)` and
`logdensityof(M, x)` evaluate the density of a measure at a point with respect to an implicit reference measure.

To evaluate a density at many points (e.g. a grid for numerical integration or plotting), [broadcast](04-design.md#sec:broadcasting) the operation rather than calling it per point: `broadcast(logdensityof, M, grid)` (equivalently `logdensityof.(M, grid)`) returns one log-density per grid element.

#### Density reweighting

| Construct | Arguments | Description |
|---|---|---|
| [`weighted`](#weighted) | `weight`, `base`, optional `p` | reweight `base`: $\mathrm{d}\nu = \text{weight} \cdot \mathrm{d}M$ |
| [`logweighted`](#logweighted) | `logweight`, `base`, optional `p` | reweight `base` in log-space: $\mathrm{d}\nu = e^{\text{logweight}} \cdot \mathrm{d}M$ |
| [`bayesupdate`](#bayesupdate) | `L`, `prior` | unnormalized posterior: `prior` reweighted by likelihood `L` (see [posterior construction](#posterior-construction)) |

- **`weighted(weight, base)`**<a id="weighted"></a> — produces the measure $\nu(A) = \int_A f(x)\, dM(x)$, with
  $d\nu = f \cdot dM$, where $f$ is a non-negative weight (a constant or a function
  of the variate $x$ of $M$) and $M$ the base measure.
  `normalize(weighted(f, Lebesgue(support = S)))` produces a probability distribution
  whose density w.r.t. Lebesgue on $S$ is proportional to $f$.

  The form `weighted(f, M, p)` uses the
  [explicit callback parameter rule](04-design.md#sec:callback-parameters),
  giving $\nu(A) = \int_A f(x, p)\,dM(x)$ for non-negative $f(x, p)$.

- **`logweighted(logweight, base)`**<a id="logweighted"></a> — like `weighted`, but the weight
 or weighting function is given in
  log-space: $d\nu = \exp(g) \cdot dM$.
  The form `logweighted(f, M, p)` uses the same parameter rule,
  with $d\nu(x) = \exp(f(x, p))\,dM(x)$.

- **`bayesupdate(L, prior)`**<a id="bayesupdate"></a> — reweights a prior measure by a likelihood object,
  producing the unnormalized posterior: $d\nu(\theta) = L(\theta) \cdot d\pi(\theta)$.
  Lowers to `logweighted((x, p) -> logdensityof(p, x), prior, L)`. See
  [posterior construction](#posterior-construction) for details.

#### Normalization and mass

| Construct | Arguments | Description |
|---|---|---|
| [`normalize`](#normalize) | `M` | rescale finite-mass `M` to the probability measure $M / Z$ |
| [`totalmass`](#totalmass) | `M` | total mass $Z = \int \mathrm{d}M$, as a scalar (closed measure only) |
| [`tilt`](#tilt) | `M`, `B` | normalize the density of `M` as a weight on the explicit base measure `B` |

- **`normalize(M)`**<a id="normalize"></a> — given a measure $M$ with finite total mass
  $Z = \mathrm{totalmass}(M) > 0$, returns the probability measure $M / Z$.
  If $Z = 0$ or $Z = \infty$, the result is undefined. On a non-nullary kernel, normalizes the
  output measures.

- **`totalmass(M)`**<a id="totalmass"></a> — returns the total mass $Z = \int dM(x)$ as a scalar value.
  Requires a closed measure (not a non-nullary kernel).

- **`tilt(M, B)`**<a id="tilt"></a> — normalizes the density of `M` as a
  weight on `B`. For closed measures, this is equivalent to
  `normalize(logweighted((x, p) -> logdensityof(p, x), B, M))`.
  Both operands must have the same variate type and shape. The result uses
  `B`'s reference measure. It is undefined unless the pointwise density
  $p_M(x) = \mathrm{densityof}(M, x)$ exists `B`-almost everywhere and
  $0 < Z = \int p_M(x)\,dB(x) < \infty$. Rewrites must preserve $p_M$ there.

  Non-nullary operands must have the same named inputs and compatible input
  types. Closed operands ignore the input. The result takes the first
  non-nullary operand's input order and applies the definition pointwise.
  Reification and differentiation retain its parameter dependencies, including
  inferred scales.
  An engine unable to evaluate the density or normalizer must refuse the query.

  ```flatppl
  scale ~ Exponential(1)
  effects ~ tilt(iid(Normal(0, scale), 3), Lebesgue(zerosum(3)))
  prior = lawof(record(scale = scale, effects = effects))
  ```

#### Additive superposition

| Construct | Arguments | Description |
|---|---|---|
| [`superpose`](#superpose) | `M1, M2, ...` | measure addition $M_1 + M_2 + \cdots$ |
| [`ksuperpose`](#ksuperpose) | `kernel, weights, parameters...` | weighted superposition $\sum_i w_i\,\kappa(\theta_i)$ of the kernel, weights and parameters broadcast together |

- **`superpose(M1, M2, ...)`**<a id="superpose"></a> — measure addition:
  $\nu(A) = M_1(A) + M_2(A) + \ldots$ All components must share the same variate
  space. The result is generally not normalized. For example:

  ```flatppl
  intensity = superpose(weighted(amplitude, signal_shape), bkg_shape)
  events ~ PoissonProcess(intensity)
  ```

  To build a normalized mixture distribution, use
  `normalize(superpose(weighted(w1, M1), weighted(w2, M2)))`. For example:

  ```flatppl
  mix = normalize(superpose(weighted(a1, normal1), weighted(a2, normal2)))
  ```

  **Provably normalized superpositions.** A `superpose` or
  [`ksuperpose`](#ksuperpose) of probability measures weighted by $w_i$ is itself
  a probability measure when every $w_i$ lies in $[0, 1]$ and the weights sum to
  one. Every conforming engine must recognize at least these forms: weights
  written as numeric literals whose values as written sum to exactly one,
  compared exactly and never through a floating-point sum; the complement pair
  `weighted(w, M1), weighted(1 - w, M2)`, where both occurrences of `w` are the
  same node and `w`'s [value set](03-value-types.md#sets) lies within
  `unitinterval`; and a weights vector `p` whose value set lies within
  `stdsimplex(n)`, either passed whole as the `weights` argument of
  `ksuperpose`, or indexed across a `superpose` as
  `weighted(p[1], M1), ..., weighted(p[n], Mn)`, where the index literals are
  exactly `1` through `n`, each written once and all indexing the same node `p`.
  For `ksuperpose`, a form is recognized only when its broadcast does not expand the
  weights.

- **`ksuperpose(kernel, weights, parameters...)`**<a id="ksuperpose"></a> — the weighted
  sum of the measures a kernel yields at several parameter values, such as a mixture
  distribution: $\nu = \sum_i w_i\,\kappa(\theta_i)$. The weights and parameters are given
  as for a [`broadcast`](04-design.md#sec:broadcasting) of the kernel in which `weights`
  takes part; each element $i$ of the broadcast contributes the component $\kappa(\theta_i)$
  with weight $w_i$, and the components are added rather than combined into a product. The
  weights must be non-negative but need not sum to one. For example:

  ```flatppl
  mix = normalize(ksuperpose(Normal, weights, mu = means, sigma = sigmas))
  ```

#### Independent composition

| Construct | Arguments | Description |
|---|---|---|
| [`joint`](#joint) | `M1, M2, ...` | independent product measure; keyword form names variates |
| [`iid`](#iid) | `M`, `size` | product $M^{\otimes N}$ over arrays of shape `size`, $N = \mathrm{prod}(\text{size})$ |

- **`joint(M1, M2, ...)`**<a id="joint"></a> — independent product measure:
  $(M_1 \otimes M_2)(A \times B) = M_1(A) \cdot M_2(B)$.

  The output variate is formed by combining the component variates via `cat`
  (see [array operations](07-functions.md#array-and-table-operations)). All components
  must have the same shape class: all scalars (yielding a vector), all vectors
  (yielding a concatenated vector), or all records with distinct field names
  (yielding a merged record). Mixing shape classes is a static error.

  For example, the measure product of a normal and an exponential probability measure,
  defined over a space of vectors, would be

  ```flatppl
  M1 = Normal(mu = 0, sigma = 1)
  M2 = Exponential(rate = 1.0)
  vj = joint(M1, M2)
  ```

  **Keyword form.** `joint(name1 = M1, name2 = M2, ...)` names the component variates,
  producing a measure over a space of records:

  ```flatppl
  rj = joint(name1 = M1, name2 = M2)
  ```

  is equivalent to
  `joint(pushfwd(fn(record(name1 = _)), M1), pushfwd(fn(record(name2 = _)), M2))`.
  Each name therefore holds its component's variate whole, whether scalar, array or
  record, so `joint(obs = iid(Normal(0, 1), 3))` is a measure over records
  `record(obs = v)` with a vector `v`, and a record-valued component becomes a nested
  record under its name.

  For kernels, `joint(K1, K2, ...)` results in a kernel that fans a single
  input out to all component kernels, so each of them receives the same input.
  The result's inputs are the union of the component kernels' inputs by name, so the
  result only supports keyword arguments. A component receives the inputs it declares
  and is unaffected by the others, as in
  [reification with interdependent boundary nodes](04-design.md#sec:kernelof).
  Measure components ignore the input. The keyword form applies unchanged,
  producing a kernel over records.

- **`iid(M, size)`**<a id="iid"></a> — the product measure $M^{\otimes N}$ over arrays of
  shape `size`, where `N = prod(size)`. `size` is a positive integer (1-D length) or
  a vector of positive integers (multi-axis shape). A `size` derived from data
  rather than written in source may resolve to
  0, giving the empty product measure, whose log-density is $0$: the empty sum
  in the [density rule for composed measures](#density-of-composed-measures).

  When `M` is record-valued and `size` is a scalar length, the variate is an
  $N$-row [table](03-value-types.md#tables) — one row per draw of `M`'s record —
  mirroring [`cartpow`](03-value-types.md#sets) on a record set. A data-derived
  `size` of zero gives the empty table with the same column schema and the
  empty-product log-density $0$. A multi-axis `size` retains the array shape.

  For example, to represent the draw of 100 IID samples from a normal distribution, use 

  ```flatppl
  obs ~ iid(Normal(mu = a, sigma = b), 100)
  ```

#### Poisson processes

| Construct | Arguments | Description |
|---|---|---|
| [`PoissonProcess`](#poissonprocess) | `intensity` | Poisson point process with intensity measure `intensity` |
| [`BinnedPoissonProcess`](#binnedpoissonprocess) | `bins`, `intensity` | bin counts of `PoissonProcess(intensity)` |

- **`PoissonProcess(intensity)`**<a id="poissonprocess"></a> — the (inhomogeneous)
  [Poisson point process](https://en.wikipedia.org/wiki/Poisson_point_process) with
  intensity `intensity`, a finite-mass measure or kernel over scalar or record-valued
  points. Variates are arrays (scalar points) or tables (record-valued points), and
  their order carries no meaning.

  For a closed intensity $\mu$ with reference measure $\rho$, total mass
  $\Lambda = \mathrm{totalmass}(\mu)$ and density
  $\lambda(t) = \mathrm{densityof}(\mu, t)$, the density of $k$ points
  $t_1, \ldots, t_k$ is

  $$e^{-\Lambda}\prod_{i=1}^{k}\lambda(t_i).$$

  The variate stands for the set of points, with multiplicities, so there is no $k!$ factor. For a kernel
  intensity, this holds for each closed output measure. A sample draws
  `k ~ Poisson(totalmass(intensity))`, then `k` IID points from
  `normalize(intensity)`.

- **`BinnedPoissonProcess(bins, intensity)`**<a id="binnedpoissonprocess"></a> — the
  bin counts of `PoissonProcess(intensity)`. `bins` has the format of
  [`bincounts`](07-functions.md#bincounts), and `intensity` is a finite-mass measure or
  kernel over the event space. Variates are integer count arrays. At fixed `bins`, it
  is equivalent to `pushfwd(fn(bincounts(bins, _)), PoissonProcess(intensity))`, or,
  for record-valued events with fields matching the bin coordinates, to
  `pushfwd(fn(bincounts(bins, record(_))), PoissonProcess(intensity))`.

  The bins are pairwise disjoint, so `BinnedPoissonProcess(bins, intensity)` is
  equivalent to `broadcast(Poisson, m)`. Here `m` has the shape of the count array,
  and `m[k]` is the mass of the intensity on the `k`-th bin of `bincounts`. For a
  record of edge vectors, a bin is the product of one bin per field.

#### Dependent composition

| Construct | Arguments | Description |
|---|---|---|
| [`kchain`](#kchain) | `M, K1, K2, ...` | accumulated-feed composition; marginalizes intermediate variates, keeps the last |
| [`jointchain`](#jointchain) | `M, K1, K2, ...` | kernel-conditioned joint; concatenates all variates (no marginalization) |
| [`markovchain`](#markovchain) | `kernel`, `init`, `n`, optional `p` | measure over a length-`n` time-homogeneous Markov trajectory |
| [`kscan`](#kscan) | `kernel`, `init`, `xs`, optional `p` | Kleisli scan; `markovchain` with per-step exogenous inputs `xs` |

- **`kchain(M, K1, K2, ...)`**<a id="kchain"></a> — accumulated-feed kernel composition.
  Keeps only the last kernel's variates, marginalizing out all intermediate variates.
  The first transition kernel receives the base variate unchanged. Each later kernel
  receives the `cat` of the variates of all preceding components, as in `jointchain`.
  The first argument may be a measure (a nullary kernel).
  See `jointchain` below for the variant that retains all variates.

  Mathematically, we define the chain of a measure $\mu(A)$ and a transition kernel $\kappa$ as

  $$\nu(B) = \int \kappa(a, B)\, d\mu(a)$$

  This involves a marginalization integral, which is generally intractable.

  ```flatppl
  prior_predictive = kchain(prior, forward_kernel)
  ```

  **Equivalence with stochastic nodes:**

  ```flatppl
  model = kchain(M1, K2, K3)
  ```

  is equivalent to

  ```flatppl
  a ~ M1
  b ~ K2(a)
  c ~ K3([a, b])
  model = lawof(c)
  ```

- **`jointchain(M, K1, K2, ...)`**<a id="jointchain"></a> — kernel-conditioned joint measure. The first argument is a
  base measure or kernel; the remaining arguments are non-nullary kernels whose inputs
  bind to the variates of everything to their left.

  `jointchain` is left-associative. In contrast to `kchain`,
  the output variate is the `cat` of the variates of all the components, as with `joint`.

  **Keyword form.** `jointchain(name1 = M, name2 = K1, ...)` names the component variates,
  producing a measure over a space of records. It is equivalent to
  `jointchain(pushfwd(fn(record(name1 = _)), M), pushfwd(fn(record(name2 = _)), K1), ...)`,
  so each name holds its component's variate whole, as in the keyword form of
  [`joint`](#joint), and each later kernel receives the record of the preceding named
  variates by the ordinary calling convention: `jointchain(a = M, b = K)` calls
  `K(record(a = a))`.

  Mathematically, we define the joint chain of a measure $\mu(A)$ and a transition kernel $\kappa$ as

  $$\nu(A \times B) = \int_A \kappa(a, B)\, d\mu(a)$$

  The density of the joint chain is the product of the constituent conditional densities —
  no marginalization integral is involved, unlike with `kchain`. So density is tractable if the densities of all the components are.

  **Equivalence with stochastic nodes:**

  ```flatppl
  model = jointchain(M1, K2, K3)
  ```

  is equivalent to

  ```flatppl
  a ~ M1
  b ~ K2(a)
  c ~ K3([a, b])
  model = lawof([a, b, c])
  ```

  **Relationship to `kchain`:**

  ```flatppl
  jointchain(M, K)
  ```

  is equivalent, for fixed `K`, to

  ```flatppl
  kchain(M, a -> joint(Dirac(value = a), K(a)))
  ```

  Like [`fchain`](04-design.md#function-composition-and-annotation), `kchain` and
  `jointchain` apply the ordinary calling convention at each step. A record-shaped
  variate supplies inputs by name only when auto-splatting applies.

- **`markovchain(kernel, init, n)`**<a id="markovchain"></a> — measure over length-`n` trajectories
  of a time-homogeneous Markov chain.
  
  `kernel` is a Markov kernel over the state space, called as `kernel(state)`; `init` is a
  value in the state space; `n` is a positive integer. Step $i$ is
  $\text{traj}_i \sim \kappa(\text{traj}_{i-1})$ with
  $\text{traj}_0 = \text{init}$. The initial value is not part of the
  trajectory. The resulting measure is a measure over arrays
  `[traj[1], ..., traj[n]]`, excluding the initial state.
  If `init` and `traj[i]` are records, then the trajectories are tables, not
  arrays.

  The form `markovchain(kernel, init, n, p)` uses the
  [explicit callback parameter rule](04-design.md#sec:callback-parameters).

  Example — Brownian motion (100 steps of $\Delta t = 0.01$, starting at zero):

  ```flatppl
  D = 4.1    % Diffusion constant
  dt = 0.01  % Time step
  f_step = x -> Normal(x, sqrt(2*D * dt))
  traj ~ markovchain(f_step, 0.0, 100)
  ```

- **`kscan(kernel, init, xs)`**<a id="kscan"></a> — Kleisli scan that generalizes `markovchain`
  with exogenous inputs threaded through each step, also a stochastic
  version of [`scan`](04-design.md#reductions).
  
  `kernel` is a Markov kernel over the state space, called as `kernel(state, x)`; step $i$ is
  $\text{traj}_i \sim \kappa(\text{traj}_{i-1}, \text{xs}_i)$ with
  $\text{traj}_0 = \text{init}$. Trajectories have length `lengthof(xs)`. As
  with `markovchain`, `init` is a value in the state space and not part of the trajectory.

  The form `kscan(kernel, init, xs, p)` uses the same
  [explicit parameter rule](04-design.md#sec:callback-parameters).

  Example — Brownian motion with variable timesteps:

  ```flatppl
  D = 4.1  % Diffusion constant
  dts = [0.01, 0.02, 0.015, 0.018, 0.012]  % Time steps
  f_step = (x, dt) -> Normal(x, sqrt(2*D * dt))
  traj ~ kscan(f_step, 0.0, dts)
  ```

#### Support restriction

| Construct | Arguments | Description |
|---|---|---|
| [`truncate`](#truncate) | `M`, `S` | restrict support of `M` to `S`: $\nu(A) = M(A \cap S)$ (does not normalize) |

- **`truncate(M, S)`**<a id="truncate"></a> — restricts the support of measure `M` to the set `S`:
  $\nu(A) = M(A \cap S)$. Does not normalize automatically.

  ```flatppl
  half_normal = normalize(truncate(Normal(mu = 0, sigma = 1), interval(0, inf)))
  ```

#### Transformation and projection

| Construct | Arguments | Description |
|---|---|---|
| [`pushfwd`](#pushfwd) | `f`, `M`, optional `p` | pushforward of `M` through `f`: $(f_* M)(Y) = M(f^{-1}(Y))$ |
| [`locscale`](#locscale) | `m`, `shift`, `scale` | affine pushforward under $x \mapsto \mathrm{scale}\,x + \mathrm{shift}$ |
| [`bijection`](#bijection) | `f`, `f_inv`, `logvolume` | annotate `f` with inverse and log-volume for density evaluation |

- **`pushfwd(f, M)`**<a id="pushfwd"></a> — pushforward of measure $M$ through function $f$:
  
  $$(f_* M)(Y) = M(f^{-1}(Y))$$

  For kernels, `pushfwd` acts on their output measures.

  The form `pushfwd(f, M, p)` uses the
  [explicit callback parameter rule](04-design.md#sec:callback-parameters).
  For an annotated [bijection](#bijection), its inverse and log-volume
  functions also receive `p` as their final argument.

  For example, a log-normal probability measure can be constructed as

  ```flatppl
  mu = Normal(mu = 0, sigma = 1)
  nu = pushfwd(exp, mu)  # → LogNormal
  ```

  The equivalent in stochastic-node form is:

  ```flatppl
  mu = Normal(mu = 0, sigma = 1)
  x ~ mu
  y = exp(x)
  nu = lawof(y)
  ```

  A pushforward can also be used to project, respectively marginalize:

  ```flatppl
  mu = relabel(iid(Normal(mu = 0, sigma = 1), 3), ["a", "b", "c"])
  pushfwd(fn(get(_, ["a", "c"])), mu)   # marginalizes out b
  ```

- **`locscale(m, shift, scale)`**<a id="locscale"></a> — affine (location-scale)
  pushforward under $x \mapsto \mathrm{scale}\,x + \mathrm{shift}$. For
  example, `locscale(Normal(0, 1), mu, sigma)` is equivalent to
  `Normal(mu, sigma)`, and `locscale(StudentT(nu), mu, sigma)` is the
  location-scale Student-t. When `m` is vector-valued, `scale` may be a
  matrix: `locscale(MvNormal(zeros(n), eye(n)), mu, lower_cholesky(cov))` is
  equivalent to `MvNormal(mu, cov)` — the affine map
  $x \mapsto Lx + \mu$, where $L$ is `lower_cholesky(cov)`. `shift` and `scale` must be
  value-compatible with the variate of `m`; for general matrix-vector affine
  maps use `pushfwd` directly.

- **`bijection(f, f_inv, logvolume)`**<a id="bijection"></a> annotates a function `f` with its
  inverse `f_inv` and the log-volume-element `logvolume` of the forward
  map. The result is a function that is semantically `f`.

  FlatPPL engines will often need the inverse of `f` and the volume
  element when computing densities of pushforward measures. Function
  inverses are hard to derive automatically and the computation of
  Jacobian determinant via automatic differentiation can be very
  inefficient, while the user or system that authors/generates FlatPPL
  may have access to both in closed form.

  `logvolume` is the generalized log-volume-element of the forward
  function --- it generalizes the log-absolute-determinant of the
  Jacobian to mappings between spaces of different dimension. It may be
  a function or a scalar value (`logvolume = 0` for volume-preserving
  bijections). The convention is that `logvolume` describes the forward
  map.

  The user asserts that `f_inv` is the inverse of `f` and that
  `logvolume` is correct with respect to how `f` is used in the FlatPPL
  module. FlatPPL implementations are not required to verify this.

  For standard cases like `exp`, FlatPPL engines can be expected to know
  the inverse and volume element, but it would be written in FlatPPL as

  ```flatppl
  exp_bijection = bijection(exp, log, identity)
  ```

  A more interesting example that includes an explicit definition of
  domain and codomain of the function is squaring on the positive reals:

  ```flatppl
  pos_x = elementof(interval(0, inf))
  sq = bijection(
      functionof(pos_x ^ 2, x = pos_x),
      functionof(sqrt(pos_x), x = pos_x),
      fn(log(2 * _))
  )
  ```

#### Engine contract for `pushfwd` density evaluation

`densityof(pushfwd(f, M), y)` and `logdensityof(pushfwd(f, M), y)` require the engine to invert `f` and apply the volume element. For a bijection `f` with inverse `f_inv` and forward log-volume `logvolume`, the density is given by the change-of-variables formula

$$\log \mathrm{densityof}(\mathrm{pushfwd}(f, M), y) = \log \mathrm{densityof}(M, f^{-1}(y)) - \mathrm{logvolume}(f^{-1}(y))$$

equivalently $\mathrm{densityof}(\mathrm{pushfwd}(f, M), y) = \mathrm{densityof}(M, f^{-1}(y)) \cdot \exp\!\left(-\mathrm{logvolume}(f^{-1}(y))\right)$. The forward log-volume is evaluated at the preimage $f^{-1}(y)$ and **subtracted** (e.g. for `exp_bijection`, `logvolume = identity`, giving the log-normal density $\log \mathrm{densityof}(M, \log y) - \log y$).

For an injective map of a measure with a counting reference measure, the
reference measure of the pushforward is the counting measure on the image of
the source support, and the forward `logvolume` is zero: point masses are
preserved. For example, `pushfwd(exp, Poisson(rate = 3))` has mass
$\mathrm{Pois}(k;\,3)$ at $e^k$.

Each part of a reference, including a product reference, uses the forward
log-volume of the map relative to its image reference. A point mass has
log-volume zero. An elementwise bijection keeps coordinate Lebesgue measure
on the same free coordinates of the image, and its forward log-volume is the
sum of the scalar log-volumes over them. For `stdsimplex(n)` and `zerosum(n)`
these are the first $n-1$ entries. The free entries form the lower triangle
for `Wishart` and `InverseWishart` and the strict lower triangle for `LKJ`
and `LKJCholesky`.

Engines must support density evaluation in the following three cases:

1. **Known-bijection registry.** Every conforming engine must recognize a fixed set of built-in bijections by name — `exp`/`log`, `log10`, `log1p`/`expm1`, `logit`/`invlogit`, `probit`/`invprobit`, `atan`, `sinh`/`asinh`, `tanh`, affine maps composed from `add`/`sub`/`neg`/`mul`/`divide` (with nonzero scaling), `pow` with finite nonzero literal exponent (of which `sqrt` = `pow(_, 1/2)` is a case), and matrix-vector affine maps such as `mu + lower_cholesky(cov) * _` — together with every explicitly `bijection`-annotated user function. For these, density evaluation is analytic using the recorded inverse and forward log-volume. A domain-restricted forward — `log`/`log10` on `posreals`, `sqrt` (and `pow`, except odd integer exponents) on `nonnegreals`, `log1p` on `interval(-1, inf)`, `logit`/`probit` on `interval(0, 1)` — additionally requires the base measure's support to lie within that domain; where it does not, density evaluation is refused rather than yielding a silently sub-probability measure.

   `cis` and zero-exponent powers are outside this registry: `cis` is periodic on
   `reals`, and a zero-exponent power is constant wherever it is defined.
   Unannotated uses follow the default density-evaluation rule in case 3 below.

2. **Structural projection.** The non-bijective projection pattern `pushfwd(fn(get(_, [...])), M)` denotes a marginalization. Engines must support projections onto whole factors of `joint` or `iid` products when the required factor densities and total masses are supported. Omitted factors contribute their total masses. Engines must also support `jointchain` prefix projections when the omitted transitions are normalized and the retained prefix density is supported. Other `jointchain` projections follow the [density rules for composed measures](#density-of-composed-measures), including their marginalization and refusal rules. Constructor structure alone does not guarantee a closed form. For projections of measures without explicit product structure, engines may either compute the marginal numerically or report a static error.

3. **Arbitrary unannotated `f`.** For a user function that is neither in the known-bijection registry nor a structural projection, `densityof`/`logdensityof` of the pushforward is a **static error** by default. Users must explicitly wrap such functions with `bijection(f, f_inv, logvolume)` to make density evaluation well-defined. Engines may optionally provide opt-in fallbacks (term-rewriting-based symbolic inversion, autodiff Jacobian for square maps), but no engine is required to do so.

Density evaluation follows the cases above and the
[reproducibility rule](#density-of-composed-measures) below.

#### Density of composed measures

The density of a composed measure is determined by the measure-algebra definitions above. For a point $x$ in the variate space, `logdensityof` reduces structurally to the densities of its operands, terminating at the per-kernel primitive `builtin_logdensityof`:

- `weighted` / `logweighted` (from $\mathrm{d}\nu = \text{weight}\cdot\mathrm{d}M$): $\log\mathrm{densityof}(\mathrm{weighted}(w, M), x) = \log w(x) + \log\mathrm{densityof}(M, x)$, and $\log\mathrm{densityof}(\mathrm{logweighted}(\ell,\allowbreak M), x) = \ell(x) + \log\mathrm{densityof}(M, x)$, where $w$ and $\ell$ are a constant or a function of the variate.
- `superpose` (measure addition): $\log\mathrm{densityof}(\mathrm{superpose}(M_1,\dots,M_k),x)=\mathrm{logsumexp}_i\,\log p_i(x)$, where $p_i$ is the density of $M_i$ against the reference $R$ of the sum.

  The reference of a measure with a density is $R=\rho+\sum_{c\in C}\delta_c$,
  with $C$ countable and $\rho(\{c\})=0$ for $c\in C$. `Dirac(value = c)` has
  $\rho=0$ and $C=\{c\}$. Every other primitive measure has its declared
  reference and $C=\varnothing$. `weighted`, `logweighted`, `normalize` and
  `truncate` keep the reference of their base measure, and `bayesupdate` keeps
  that of the prior. A bijective `pushfwd` maps each $c$ to its image.
  A product has $C=\prod_j C_j$. A kernel has the union of $C$ over all
  its inputs, also when applied.

  A sum of sums counts as one sum. Let summand $i$ have reference
  $R_i=\rho_i+\sum_{c\in C_i}\delta_c$ with $\rho_i$ on $S_i$.
  If $\rho_i=0$, take $S_i=\varnothing$.
  A summand that is the zero measure has $S_i=\varnothing$.
  For products over the same factors, combine the references factor by
  factor if each family of corresponding factors admits a common reference.
  Otherwise compare the products as whole sets.

  The restrictions of $\rho_i$ and $\rho_j$ to $S_i\cap S_j$ must be equal.
  Otherwise the sum has no common reference and the density is refused. Let
  $\rho$ be the measure on $\bigcup_i S_i$ whose restriction to each $S_i$ is
  $\rho_i$, and let $D=\bigcup_i C_i$. The sum has
  $C=\{c\in D:\rho(\{c\})=0\}$.

  Against $R$, the density of summand $i$ is its own density times the factor
  $dR_i/dR$. The factor is $R_i(\{c\})/R(\{c\})$ at $c\in D$, one elsewhere on
  $S_i$ and zero outside $S_i$. A zero factor gives a zero term. For product
  references combined factor by factor, the factors multiply.
  If two sets $S_i$ and $S_j$, not combined factor by factor, meet on a set null for each reference,
  the density of the sum at the intersection takes the common limit from
  the separate sets when it exists.
  Otherwise the value there is unspecified.

  For example,
  `densityof(superpose(weighted(2.0, Dirac(0.25)), weighted(3.0, Uniform(unitinterval))), 0.25)`
  is 2.
- `ksuperpose` (weighted measure addition over the components): $\log\mathrm{densityof}(\mathrm{ksuperpose}(\kappa,\allowbreak w,\allowbreak \theta), x) = \mathrm{logsumexp}_{i}\allowbreak\left(\log w_i + \log\mathrm{densityof}(\kappa(\theta_i), x)\right)$, so a zero weight contributes $-\infty$ and drops out. All components come from one kernel and so share one reference measure — the mixture's. For a table `T` with one column per input of a kernel `K` that does not accept a lone positional argument, and positive weights `w`, `logdensityof(ksuperpose(K, w, T), x)` is equivalent to `logsumexp(log.(w) .+ logdensityof.(likelihoodof(K, x), T))`.
- `normalize` (from $M / Z$): $\log\mathrm{densityof}(\mathrm{normalize}(M), x) = \log\mathrm{densityof}(M, x) - \log Z$, with $Z = \mathrm{totalmass}(M)$ finite and nonzero.
- `tilt`: $\log\mathrm{densityof}(\mathrm{tilt}(M, B), x) = \log\mathrm{densityof}(M, x) + \log\mathrm{densityof}(B, x) - \log Z$, where $Z = \int \mathrm{densityof}(M, x)\,dB(x)$ is finite and positive.
- `truncate` (from $\nu(A) = M(A \cap S)$): $\log\mathrm{densityof}(\mathrm{truncate}(M, S), x)$ is $\log\mathrm{densityof}(M, x)$ for $x \in S$ and $-\infty$ otherwise.
- `PoissonProcess` and `BinnedPoissonProcess` (from their [definitions](#poisson-processes)): $\log\mathrm{densityof}(\mathrm{PoissonProcess}(\mu), t) = -\mathrm{totalmass}(\mu) + \sum_{i} \log\mathrm{densityof}(\mu, t_i)$, and `BinnedPoissonProcess` reduces to `broadcast(Poisson, m)` with the bin masses `m`.
- `joint` and `iid` (independent products): $\log\mathrm{densityof}(\mathrm{joint}(M_1,\allowbreak M_2), [x_1, x_2]) = \log\mathrm{densityof}(M_1, x_1) + \log\mathrm{densityof}(M_2, x_2)$, and $\log\mathrm{densityof}(\mathrm{iid}(M, n), x) = \sum_i \log\mathrm{densityof}(M, x_i)$.
- `jointchain` (the product of the constituent conditional densities): $\log\mathrm{densityof}(\mathrm{jointchain}(M,\allowbreak K), [a, b]) = \log\mathrm{densityof}(M, a) + \log\mathrm{densityof}(K(a), b)$.
- `markovchain` and `kscan` (the product of the step conditional densities, the initial value contributing no factor): $\log\mathrm{densityof}(\mathrm{markovchain}(\kappa,\allowbreak \text{init}, n), \text{traj}) = \sum_{i=1}^{n} \log\mathrm{densityof}(\kappa(\text{traj}_{i-1}), \text{traj}_i)$ with $\text{traj}_0 = \text{init}$, and likewise for $\mathrm{kscan}(\kappa, \text{init}, \text{xs})$ over $i = 1, \dots, \mathrm{lengthof}(\text{xs})$ with the step kernel $\kappa(\text{traj}_{i-1}, \text{xs}_i)$.

`kchain` marginalizes the intermediate variate, so its density is the marginal integral $\int \mathrm{densityof}(K(a), x)\,\mathrm{d}M(a)$. This is generally intractable; an engine evaluates it in closed form, or by enumeration of a discrete latent, and otherwise reports a static error.

**Reproducibility.** An engine may compute a density by any method the reductions above admit, stochastic methods included, provided the value is reproducible *with respect to that engine*: the same query, on the same implementation and hardware, yields the same value.

### Likelihoods and posteriors

#### Likelihood construction

| Construct | Arguments | Description |
|---|---|---|
| [`likelihoodof`](#likelihoodof) | `K`, `obs` | likelihood object: density of kernel `K` at observed `obs`, as a function of `K`'s input |

<a id="likelihoodof"></a>**`likelihoodof(K, obs)`** takes a kernel `K` and observed data `obs`, and produces a
**likelihood object**: the density of `K` evaluated at `obs`, as a function of the
kernel's input parameters. The result is a semantic object, not a plain function — this
prevents accidental confusion between density and log-density values. Likelihood values
are extracted explicitly via `densityof(L, theta)` and `logdensityof(L, theta)`.
The parameter point `theta` is a record with one field per input of `K`, bound to those
inputs by name for any number of inputs, so a kernel with the single input `mu` is
evaluated at `record(mu = 1.0)`, not at `1.0`.

Mathematically, `densityof(likelihoodof(K, obs), theta)` corresponds to
$\mathrm{pdf}(\kappa(\theta), x)$, where $\kappa$ is the kernel and $x$ the observed data.

**Multiple observations.** `likelihoodof` does not implicitly construct IID products
of the model kernel. The shape of variates of (the probability measures generated by)
the kernel must match the shape of the observed data. Product kernels must be created
explicitly, e.g. via `iid` for multiple IID observations.

**Region-restricted likelihoods** are constructed by explicitly restricting the model
and filtering the data, based on a validity region (represented by a set) before
constructing the likelihood.

For IID observation models with `n` observations:

```flatppl
mu = elementof(reals)
model = Normal(mu = mu, sigma = 1.0)
obs_values = [1.2, 3.4, 5.1, -1.5, 2.8]

R = interval(-3.0, 3.0)
obs_R = filter(fn(_ in R), obs_values)
n = lengthof(obs_R)
model_R = normalize(truncate(model, R))
L_R = likelihoodof(functionof(iid(model_R, n)), obs_R)
```

For Poisson process models (note that `truncate` does not normalize, this is important here):

```flatppl
lambda_bar = elementof(posreals)
intensity = weighted(lambda_bar, Lebesgue(support = reals))
obs_events = [1.2, 3.4, 5.1, -1.5, 2.8]

R = interval(-3.0, 3.0)
obs_R = filter(fn(_ in R), obs_events)
model_R = PoissonProcess(truncate(intensity, R))
L_R = likelihoodof(functionof(model_R), obs_R)
```

For binned count models, use `selectbins` to select whole bins:

```flatppl
edges = [0.0, 1.0, 2.0, 3.0, 4.0, 5.0]
obs_counts = [10, 12, 15, 8, 5]
mu_scale = elementof(posreals)
nominal = [5.0, 6.0, 7.0, 4.0, 2.5]
expected_counts = broadcast(mul, mu_scale, nominal)

R = interval(-3.0, 3.0)
obs_R = selectbins(edges, R, obs_counts)
expected_R = selectbins(edges, R, expected_counts)
model_R = broadcast(Poisson, expected_R)
L_R = likelihoodof(functionof(model_R), obs_R)
```

#### Combining likelihoods

| Construct | Arguments | Description |
|---|---|---|
| [`joint_likelihood`](#joint_likelihood) | `L1, L2, ...` | combine likelihoods by multiplying densities (summing log-densities) |

<a id="joint_likelihood"></a>**`joint_likelihood(L1, L2, ...)`** combines multiple likelihoods into a single likelihood
by multiplying their density values (equivalently, summing log-densities):

$$\log L(\theta) = \log L_1(\theta) + \log L_2(\theta) + \ldots$$

A joint likelihood

```flatppl
mu = elementof(reals)

model1 = functionof(Normal(mu = mu, sigma = 1.0))
model2 = functionof(Normal(mu = 2.0 * mu, sigma = 0.5))
obs1 = 1.5
obs2 = 3.2

L1 = likelihoodof(model1, obs1)
L2 = likelihoodof(model2, obs2)
L = joint_likelihood(L1, L2)
```

is equivalent to (with the same `model1`, `model2`, `obs1`, `obs2` as above)

```flatppl
model = joint(model1, model2)
obs = cat(obs1, obs2)
L = likelihoodof(model, obs)
```

#### Posterior construction

| Construct | Arguments | Description |
|---|---|---|
| [`bayesupdate`](#bayesupdate) | `L`, `prior` | unnormalized posterior: `prior` reweighted by likelihood `L` |

**`bayesupdate(L, prior)`** produces the **unnormalized** posterior measure:

$$\nu(A) = \int_A L(\theta) \, d\pi(\theta)$$

with density

$$d\nu(\theta) = L(\theta) \cdot d\pi(\theta)$$

where $L(\theta) := \mathrm{densityof}(L, \theta)$ is the likelihood value at $\theta$ (the likelihood object is evaluated via `densityof`, not applied directly as a function).

For example

```flatppl
mu = elementof(reals)
model = Normal(mu = mu, sigma = 1.0)
obs = 2.5
L = likelihoodof(functionof(model), obs)
prior = joint(mu = Normal(mu = 0, sigma = 2.0))
posterior = bayesupdate(L, prior)
```

`bayesupdate` can be lowered to `logweighted`:

```flatppl
pstr = bayesupdate(L, prior)
```

is equivalent to

```flatppl
pstr = logweighted((x, p) -> logdensityof(p, x), prior, L)
```

The evidence `Z` can be expressed as

```flatppl
Z = totalmass(pstr)
```

though it is typically not tractable.

#### Structural disintegration

| Construct | Arguments | Description |
|---|---|---|
| [`disintegrate`](#disintegrate) | `selector`, `joint_measure` | split a joint into a `(forward kernel, marginal)` tuple along `selector` |

Bayesian models are sometimes expressed by direct construction of the joint probability measure
over parameters and observations. Stan-like probabilistic languages primarily or exclusively
express Bayesian models this way. To construct a FlatPPL likelihood and posterior from such a
joint model, the joint must be split into a forward kernel (observation model), and a marginal
measure (prior). The forward kernel can then be combined with some observed data to build a
likelihood.

In measure theory, such a decomposition is known as disintegration. Given a
joint measure $\mu$ on the standard Borel space $\mathcal{A} \times \mathcal{B}$,
let $\nu$ be its marginal on $\mathcal{A}$. If $\nu$ is $\sigma$-finite, the
disintegration theorem gives a kernel
$\kappa: \mathcal{A} \to M(\mathcal{B})$ such that:

$$\mu(A \times B) = \int_A \kappa(a, B)\, d\nu(a)$$

This generalizes conditional probability to joint measures with a
$\sigma$-finite marginal.

The general disintegration theorem allows for disintegration along arbitrary
measurable functions, not just orthogonal projections. FlatPPL does not support
such general symbolic disintegration in the style of Hakaru
([Narayanan et al., 2016](17-references.md#narayanan2016); see also
[Shan & Ramsey, 2017](17-references.md#shan2017) on exact Bayesian inference by
symbolic disintegration). 
FlatPPL instead supports **structural disintegration** via `disintegrate`, which returns
the kernel $\kappa$ and the marginal $\nu$ together as a tuple. It decomposes the DAG
of a joint measure, given the names or indices of the joint variates that correspond
to the variates of the forward kernel (and so also correspond to the entries of the
observed data).

For example:

```flatppl
# Equivalent to a Stan/Pyro/Turing.jl model
sigma = 1.0
a ~ Normal(mu = 0.0, sigma = 2.0)
b ~ Normal(mu = a, sigma = sigma)
joint_model = lawof(record(a = a, b = b))

# Structural disintegration
forward_kernel, prior = disintegrate(["b"], joint_model)

# Now construct likelihood and posterior
obs = record(b = 2.1)
L = likelihoodof(forward_kernel, obs)
posterior = bayesupdate(L, prior)
```

<a id="disintegrate"></a>**`disintegrate(selector, joint_measure)`** returns a tuple `(kernel, base_measure)`,
where `kernel` is the conditional kernel for the selected variates and `base_measure`
is the marginal base measure — the measure obtained by marginalizing the selected
variates out of the joint. For a record-shaped complement, `kernel` takes its fields
as keyword-only inputs. For a positional complement, it takes one ordered input,
`complement`, containing the whole complement.

Selectors work like in `get`: `"b"` selects the bare value, `["b"]` selects a
`record(b = ...)`.

The returned kernel and base measure satisfy the disintegration identity above
when the selected and remaining variates are identified with their original
fields or coordinate positions.

`jointchain(base_measure, kernel)` is directly equivalent to `joint_measure`
only when its `cat` output already has the original variate structure and order.
Otherwise reconstruction requires explicit output adaptation before composition
where needed, followed by restoration of the original field or coordinate order.
For example, a bare scalar field selected by `"b"` can be restored with
`relabel(kernel, ["b"])` before composition. A final `pushfwd` can restore field
or coordinate order using the existing value constructors.

For the large class of joint models whose factorization structure is explicit in the
DAG, `disintegrate` can be implemented via straightforward graph inspection. For
models that involve internal marginalization, non-bijective changes of variables, or
other transformations that destroy explicit factorization structure, the
decomposition may be intractable and may not be supported.

#### Measure restriction

| Construct | Arguments | Description |
|---|---|---|
| [`restrict`](#restrict) | `M`, `x` | unnormalized conditional measure of `M` given record/table `x` |

<a id="restrict"></a>**`restrict(M, x)`** is the non-normalized conditional measure of `M` given
`x`.

`M` must be a closed measure over a space of records or tables and `x` must
be a record/table so that all field/column names of `x` appear in the
field/column names of variates of `M`.

`restrict` is defined via measure disintegration. There are two
equivalent formulations, differing in which disintegration direction
is taken; both yield the same conditional measure.

**Selector disintegration.** Disintegrate `mu` along the field names
of `x`:

```flatppl
x = record(a = ..., b = ...)
nu = restrict(mu, x)
```

is equivalent to

```flatppl
x = record(a = ..., b = ...)
kernel, marginal = disintegrate(["a", "b", ...], mu)
nu = bayesupdate(likelihoodof(kernel, x), marginal)
```

and equivalent, in a non-Bayesian formulation, to

```flatppl
x = record(a = ..., b = ...)
kernel, marginal = disintegrate(["a", "b", ...], mu)
nu = logweighted((z, p) -> logdensityof(p[1](z), p[2]), marginal, (kernel, x))
```

**Complement disintegration.** Alternatively, disintegrate `mu` along
the *complement* of `x`'s fields:

```flatppl
x = record(a = ..., b = ...)
nu = restrict(mu, x)
```

is equivalent to

```flatppl
x = record(a = ..., b = ...)
kernel, marginal = disintegrate([...complement of "a", "b", ...], mu)
nu = logweighted(logdensityof(marginal, x), kernel(x))
```

Often only one of the two disintegration directions will be viable via
structural disintegration. If both are viable, complement disintegration
should be preferred as it only requires homogenous instead of inhomogenous
weighting of a measure.

With a record literal, the restriction point can be given inline:

```flatppl
nu = restrict(mu, (a = ..., b = ...))
```

*Posterior construction.* `restrict` is a useful tool to construct Bayesian
posteriors, for example

```flatppl
prior = joint(mu = Normal(0, 1), sigma = Exponential(1))
model_kernel = (mu, sigma) -> joint(obs = iid(Normal(mu, sigma), 5))
obs = [0.9, 0.7, -1.2, 0.3, -0.5]
joint_model = jointchain(prior, model_kernel)
posterior = restrict(joint_model, (obs = obs))
```

*Prior parameter pinning.* `restrict` can also be used to pin parameters
of Bayesian priors to fixed values:

```flatppl
prior = joint(mu = Normal(0, 1), sigma = Exponential(1))
restricted_prior = restrict(prior, (sigma = 0.8))
```

Note that the prior must be amenable to structural disintegration with
respect to the pinned parameter(s).
