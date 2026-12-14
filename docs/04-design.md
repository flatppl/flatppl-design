## <a id="sec:design"></a>Language design

This section details the semantics of FlatPPL's core constructs: modules, objects,
and callables, and built upon them variates, measures, deterministic and stochastic
graphs, and more.

### <a id="sec:namespaces"></a>Objects, expressions, names and modules

The FlatPPL language consists of **objects** (**measures**, **likelihood objects**,
**tuples**, or **values** like numbers, arrays, records and tables). Objects include
**callables** (value functions, constructors, transition kernels and special
operations) that operate on objects.

Ordinary **callables** have named inputs and a single output; that output may be a
tuple bundling multiple components (see [Tuples](03-value-types.md#sec:tuples)). Special operations
are callables that handle inputs in a different way and typically provide higher-level
semantics. The output of any callable depends deterministically on its inputs and calls
may not have any side effects. No callables may have nullary inputs, as this would
make them equivalent to known values.

Numerical precision (e.g., 32-bit vs. 64-bit floating point) is not specified by
FlatPPL; the choice is left to implementations and their users.

A FlatPPL **module** is an unordered set of bindings of names to expressions. Expressions
are single or nested calls that bind expressions (literal or by name reference)
to inputs of callables.

FlatPPL is loop-free and has no block structure, so a module is implicitly a directed
acyclic graph (**DAG**), which may not be fully connected. The nodes in that graph are
the named and unnamed (results of) calls, the edges are the connections between
outputs and inputs of calls.

The graphs of several modules can be combined, see [Module composition](#sec:modules)
below for details.

Note: Record field names and table column names are local to their object and not
part of the global module namespace, nor are the argument names of functions
and kernels.

### <a id="sec:binding-names"></a>Binding names

**Public bindings.** Names that do not begin with an underscore are public: they
form the interface of a FlatPPL module. They must match the regular expression
`^[A-Za-z][A-Za-z0-9_]*$`.

A binding whose value is a module reference (from `load_module`, `standard_module`
or `remote_module`, see [Module composition](#sec:modules)) is never part of the
public interface,
whatever its name: it names a namespace for member lookups, not a value another
module can import.

**Private bindings.** Binding names that begin with a single underscore and do not
end with an underscore (regular expression
`^_[A-Za-z]([A-Za-z0-9_]*[A-Za-z0-9])?$`), e.g. `_tmp`, are private to a module.
They are not part of the module's public interface and may be eliminated, inlined,
renamed, or otherwise not preserved by tooling such as term-rewriting or dead-code
elimination.

The bare underscore `_` is itself a valid binding name. Each occurrence of `_` on the left-hand side (standalone or inside a decomposition, e.g. `value, _ = rand(m, rstate)`)
lowers to a distinct auto-generated private name. So `_` may be used to discard
values.

**Auto-generated names.** Names starting with a double underscore (regular
expression `^__[A-Za-z0-9][A-Za-z0-9_]*$`) are reserved for automatically generated
module-level binding names. Like other underscore-prefixed names they are
private and elidable. Auto-generated binding names with a purely numerical
ID are denoted in hexadecimal form with a `__0x` prefix in the canonical
FlatPPL and FlatPIR syntax (regular expression `^__0x[0-9a-f]+$`), but may be
encoded differently in other representations of the language.

**Placeholder names.** Names starting and ending with a single underscore (regular
expression `^_[A-Za-z]([A-Za-z0-9_]*[A-Za-z0-9])?_$`) are reserved for placeholder
variables inside `functionof` and `kernelof` (see
[placeholders and holes](#placeholders-and-holes)). They must not be used for
module-level bindings.

**Name resolution.** FlatPPL has two predefined modules: `self` refers to the
current module, and `base` is a predefined module containing FlatPPL's built-ins.
`self.foo` always refers to a current-module binding; `base.foo` always refers to
a built-in. `self` and `base` themselves are reserved names and cannot be bound
to something else.

An unqualified name (no `self.` or `base.` prefix) resolves as follows:

1. If the name is bound in the current module, it resolves to that binding.
2. Otherwise, it resolves to the FlatPPL built-in of that name.

Unresolvable names are static errors.

This makes built-in names shadowable: a module may bind any name except for
`self`, `base` and the [reserved words](05-syntax.md#formal-grammar). Adding new
built-ins to FlatPPL is therefore a non-breaking change.

### <a id="sec:calling-convention"></a>Calling conventions

Nullary calls (`f()`) are not allowed. All inputs of an ordinary callable are required.

All ordinary callables — built-in or user defined value functions, constructors or
transition kernels —  accept arguments in two or three forms (denoted here in the
canonical syntax):

- **Keyword arguments** (named arguments): `f(a = x, b = y, ...)`. Arguments are bound
  to inputs by name, the order of the arguments is not relevant.

- **Auto-splatting** (of records, table columns and tuples): Callables that do not accept
  a lone positional argument, having two or more inputs or keyword-only inputs,
  support auto-splatting. If such a callable is called with a single positional argument
  that is a record or table, that argument is decomposed into keyword arguments (record
  field names and values or table column names and columns). Field or column names that
  do not match the callable's argument names are a static error. If such a callable has
  ordered inputs and is called with a single positional argument that is a tuple, that
  tuple is decomposed into positional arguments. A tuple whose length differs
  from the number of inputs is a static error.

  Auto-splatting is shallow.

  So a function `f(a, b, c)` can be called as `f(record(a = x, b = y, c = z))` or
  `f(table(a = x, b = y, c = z))`, equivalent to `f(a = x, b = y, c = z)`, or as
  `f((x, y, z))`, equivalent to `f(x, y, z)`.

  A function `g(a)` accepts a lone positional argument, so `g(record(a = x))`,
  `g(table(a = x))` and `g((x, y))` always pass the record, table or tuple to `g`
  whole: auto-splatting only takes the interface of `g` into account, not the
  types of its inputs, and would be ambiguous for such a callable.

- **Positional arguments**: `f(x, y, ...)`. Positional arguments are accepted only if
  the callable has ordered inputs, so that the arguments can be mapped to the inputs in order.

All built-in ordinary callables have a defined input order and accept both positional and
keyword arguments.

Special operations have zero to three *distinguished inputs*: unnamed, ordered inputs
of fixed arity. They may have additional variadic named or unnamed inputs, the order
of which may or may not be significant. The total number of inputs is never zero:

- `elementof`, `external`, `draw`: One distinguished input.
- `vector`: Unnamed variadic inputs with significant order.
- `tuple`: Unnamed variadic inputs with significant order (minimum two).
- `record` and `table`: Named variadic inputs with significant order.
- `functionof` and `kernelof`: One distinguished input, plus optional variadic
  boundary inputs with significant order, given either all as keyword arguments
  or all as bare binding names or placeholders (see
  [reification boundaries](#sec:functionof)).
- `lawof`, `fixed`: One distinguished input.
- `broadcast`: One distinguished input for the function to be broadcast, plus
  named or unnamed inputs that match the inputs of that function.
- `broadcasted`: One distinguished input.
- `cat`, `fchain`, `kchain`: Variadic unnamed inputs with significant order.
- `cartprod`, `joint`, `jointchain`: Variadic unnamed or named inputs with
  significant order.
- `get`: One distinguished input plus variadic unnamed input with
  significant order.
- `superpose`: Variadic unnamed inputs with no significant order.
- `load_module`: One distinguished input plus optional variadic named inputs with
  no significant order.
- `standard_module`: Two distinguished inputs.
- `remote_module`: Two distinguished inputs plus optional variadic named inputs with
  no significant order.
- `opaque_function`: Two distinguished inputs.
- `opaque_measure`: Two distinguished inputs plus the optional named input `reference`.
- `opaque_kernel`: Three distinguished inputs plus the optional named input `reference`.
- `opaque_likelihood`: One distinguished input plus the optional named input
  `observations`.
- `weighted`, `logweighted`: Two distinguished inputs.
- `aggregate`, `metricsum`: Three distinguished inputs.
- `markovchain`, `kscan`: Three distinguished inputs.
- `ksuperpose`: Two distinguished inputs (the kernel and the weights), plus
  named or unnamed inputs that match the inputs of that kernel, broadcast-fashion.

A distinguished input has no name and so cannot be passed by keyword. The
[measure combinators](06-measure-algebra.md#sec:measure-algebra) likewise take their
non-variadic inputs positionally: a keyword spelling such as `normalize(M = mu)` is a static error.
Where this specification refers to a distinguished input by a name, as in
`aggregate(f_reduction, output_axes, expr)`, the name identifies the input in prose
only. A call binds the input by position, never by keyword argument.

#### <a id="sec:callback-parameters"></a>Explicit callback parameters

The operations below accept an optional final parameter object `p`. When present,
it is passed whole as the callback's final argument. Without `p`, that argument
is omitted.

| Operation | Callback application |
|---|---|
| `weighted(f, M, p)`, `logweighted(f, M, p)`, `pushfwd(f, M, p)` | `f(x, p)` for the whole variate `x` |
| `filter(pred, data, p)` | `pred(x, p)` for each element or row `x` |
| `reduce(f, xs, p)` | `f(acc, next, p)` |
| `scan(f, init, xs, p)` | `f(acc, next, p)` |
| `markovchain(kernel, init, n, p)` | `kernel(state, p)` |
| `kscan(kernel, init, xs, p)` | `kernel(state, xs[i], p)` |

### <a id="sec:variate-measure"></a>Variates and measures

FlatPPL distinguishes **variates** from **measures** and **kernels**.
A variate represents a specific value — one realization in any given evaluation
of the model. A measure or kernel, by contrast, represents the entire distribution
over possible values. More formally, measures are monadic while variates are not.

Keeping variates and measures distinct matters because arithmetic means different
things for each: In mathematics, $2 \cdot x$ transforms a variate (producing a new
variate with twice the value), while $2 \cdot \mu$ rescales the measure (multiplying
its mass on every set by 2).
FlatPPL supports both via different syntax — arithmetic on variates,
`weighted(...)` on measures.

A binding of the form `c = f(a, b)` introduces a **deterministic node** in the computational DAG.
A binding of the form `x ~ Normal(mu = c, sigma = s)`, equivalent to
`x = draw(Normal(mu = c, sigma = s))`, introduces a **stochastic node**.
In generative mode, a stochastic node yields a sampled value; in scoring mode,
it contributes a density term that is either evaluated (if observed) or marginalized out
(if latent).

FlatPPL intentionally supports two equivalent mechanisms to express stochastic computations:

1. **Stochastic-node notation** expresses models as a mix of deterministic computations
   and `draw` statements, reading like a generative recipe.
2. **Measure-composition notation** writes models as a mix of deterministic computations
   and measure algebra, using `weighted`, `joint`, `jointchain`, `kchain`, `pushfwd`, and
   related operations to combine and transform measures.

Both can be used together in a FlatPPL module, but they map to different types of
probabilistic coding systems.
Stochastic-node notation mirrors probabilistic programming languages like Stan and Pyro,
while measure composition mirrors the HS³ and RooFit approach. By supporting both approaches,
FlatPPL can be emitted from both types of systems. Term-rewriting via FlatPIR can raise
and lower code to match either of them. This enables FlatPPL and FlatPIR to act as
an interoperability platform.

### Internal parameters and external inputs

FlatPPL declares unresolved values via two special operations:

- `elementof(S)` — declares a module-internal parameter that takes a specific value
  during a single evaluation of a subgraph that contains it; the value may vary between
  evaluations (e.g., during parameter inference).
- `external(S)` — declares a module-external input. The value must be supplied by
  applications that use the module or by modules that load the containing module and
  bind this input to a fixed value in their own namespace. Module inputs can be
  thought of as hyperparameters and their values don't change between subgraph
  evaluations.

```flatppl
n_dims = external(posintegers)
mu = elementof(reals)
sigma = elementof(interval(0.0, inf))
dist = iid(Normal(mu = mu, sigma = sigma), n_dims)
x ~ dist
y = 2 * x
```

The distinction between `external` and `elementof` determines phase classification
(see below), closure behavior in `functionof`
(see [application and reification](#application-and-reification)), and cross-module
binding rules for `load_module` (see [Multi-file models](#sec:modules)).

### <a id="phases"></a>Phases

FlatPPL classifies every binding into one of three phases by ancestor analysis:

- **fixed** — no `elementof(...)` ancestor and no `draw(...)` ancestor, but may have
  `load_data(...)` ancestors.
- **parametric** — at least one `elementof(...)` ancestor, no `draw(...)` ancestor.
- **stochastic** — at least one `draw(...)` ancestor.

External inputs and loaded data (length and content) are fixed; `elementof` inputs are
parametric; `draw` nodes are stochastic. Phase propagates through the DAG: a
binding's phase is the dominant of its ancestors' phases
(stochastic > parametric > fixed).

Records, arrays, tables, and tuples may bundle components of differing phases; under
the ancestor rule the container carries the joined phase, and projections inherit
it. This is conservative — a projection such as `r.a` technically depends on the
entire record's ancestors, even though its value is just one field. Engines may
sharpen this by flattening projections with statically known selectors (`r.field`,
`t[i]` with integer literal index, or the corresponding `get(...)` and decomposition
forms) before phase analysis or the ancestor trace, which recovers the selected
component's phase directly.

Both fixed and parametric bindings are deterministic, but their values have
different life cycles: A FlatPPL module can be thought of as having an initialized
state, where external inputs have been set and data and referenced modules have been
loaded. Fixed values are the values that are given or deterministically computable
at this point and so do not change after module initialization. Parametric values
differ between evaluations of the same subgraph (e.g. of a likelihood) of the
initialized module, given different inputs. Note that this is a mental model,
applications are not required to use an explicit initialization state to implement
these semantics.

Phase governs closure behavior
(see [application and reification](#application-and-reification)) and load-time
binding rules (see [Multi-file models](#sec:modules)).

### Application and reification

FlatPPL provides operations that turn subgraphs into first-class objects and
vice versa.

![](diagrams/reification.svg)

A function represents a deterministic DAG that may be either implicit
(built-in) or explicitly constructed via reification.
Ordinary function application `y = f(a, b, ...)` introduces a deterministic
node `y` into the graph. `functionof(y)` goes in the opposite direction:
it reifies the ancestor subgraph of `y` as a first-class function — the
backward program slice of `y` ([Weiser, 1981](17-references.md#weiser1981)).

Conversely, a probability measure represents a reified stochastic DAG, either
implicit (built-in) or explicit. `x ~ m` (equivalent to `x = draw(m)`)
introduces a stochastic node `x` by drawing a variate from a normalized
measure (i.e. a probability measure) `m`. In the other direction,
`m = lawof(x)` reifies the ancestor subgraph of `x` as a probability
measure — the law of `x` as a random variable. The identity law relating the
two directions is stated under [reification to measures](#sec:lawof) below.

`draw` differs fundamentally from [`rand`](07-functions.md#sec:random): `rand` produces
a concrete random value, while `draw` introduces a stochastic node that represents the
existence of a random value. Applying `rand` to a measure reified from a DAG that
contains `draw` nodes resolves those draws to concrete random values; evaluating a
density on the same measure instead takes those stochastic nodes as inputs to the
density (unless they are marginalized out in the stochastic graph).

<a id="sec:functionof-measure"></a>**Reifying measure-valued expressions to kernels.**
If `functionof` is applied to a measure node, it generates a transition kernel — a
measure-generating callable in FlatPPL — instead of a function. If the measure
is normalized, the resulting kernel is a Markov kernel.

`functionof` reifies a value or measure node in the computational graph to a
value function or transition kernel. `lawof` reifies a value node to a
probability measure.

`kernelof` (see below) combines `lawof` and `functionof`.

#### <a id="sec:lawof"></a>Reification to measures

`lawof(x)` reifies the ancestor sub-DAG of `x` as the **probability measure** that
is the law of `x` — the probability measure that `x`, considered as a random
variable, is distributed according to.

**Identity law.** `lawof(draw(m))` is equivalent to `m` for any probability measure
`m` with fixed or parametric phase. If `m` itself has stochastic phase, then
`lawof(draw(m))` is the law of the draw with the stochastic ancestors of `m`
marginalized out.

For example, with

```flatppl
x ~ Normal(0, 1)
y ~ Normal(0, 1)
A = joint(lawof(x), lawof(x))
B = joint(lawof(x), lawof(y))
C = lawof([x, y])
D = lawof([x, x])
```

`A`, `B`, and `C` are the same product of two standard Normal laws, and `D` is
the diagonal law.
The named form `lawof((a = x, b = y))` gives the joint law over a record.

**Phase of the reified law.** Although the ancestor subgraph
of the argument of `lawof` will typically include stochastic nodes, the
resulting measure is itself deterministic (of parametric or fixed phase):
`lawof` absorbs stochasticity into the reified law rather than propagating it
outward. Thus `functionof` can reify subgraphs that include stochastic nodes as
long as they are reified to measures (see below).

#### <a id="sec:functionof"></a>Reification to functions and kernels

When called with a single argument (without boundary specifications, see below),
`functionof` traces the ancestor subgraph of its argument back to all leaves of
parametric phase — that is, all `elementof` leaves. These leaf nodes become the
inputs of the reified callable (a function or a kernel). Fixed ancestors
(including `external(...)` and `load_data(...)` nodes) are closed over and do
not become inputs.

`functionof` can be called with additional keyword arguments to designate and
label boundary nodes, stopping the graph trace there — so these nodes become,
under their new names, the inputs of the resulting function or kernel.
Boundary inputs themselves may be of parametric or stochastic phase, but not
fixed phase. `functionof` effectively substitutes each boundary node `a` with
an input node `elementof(valueset(a))` under the given name.

Referential transparency is a core property of FlatPPL. This requires that,
after boundary substitution, every path from a `draw` to the reified output
must pass through a `lawof` that absorbs its stochasticity. `lawof` nodes in the
subgraph only operate within that subgraph, including marginalization. With
boundary specifications, the boundary inputs must be the only leaves with
parametric phase in the subgraph. A reified callable closes only over fixed-phase
ancestors and has fixed phase itself.

Consider a simple deterministic computation:

```flatppl
c = a ^ 2
d = max(b, 1.5)
e = c * d
```

Here `e` is a specific value during any given evaluation of the code.
But the computation that produces `e` from `a` and `b` is useful in its own
right: we might want to apply it elementwise over arrays, or use it as a
transformation in `pushfwd`. The name `e` refers to a value, not to the
computation that produced it, so we need a way to extract the computation as
a first-class function:

```flatppl
f = functionof(e)                   # f: {a, b: Real} → Real
C = broadcast(f, a = A, b = B)      # apply f elementwise over arrays A, B
```

`functionof(e)` captures the entire computation leading to `e` — the sub-DAG
that contains `e` and all its ancestors — as a reusable function object.

The argument names of the resulting function are the names of the leaf nodes of the
reified sub-DAG; the input nodes of the function are decoupled from these leaf nodes.
Fixed ancestor nodes are closed over and not exposed as inputs. As the graph nodes
are not ordered, the function only supports keyword arguments, not positional arguments.

The output type of the reified function matches the type of the argument of `functionof`:

```flatppl
f = functionof(e)                                    # scalar output
f = functionof(record(x = something, y = other))     # record output
f = functionof([something, other])                    # array output
f = functionof((something, other))                   # tuple output
```

Boundary inputs may also be tuples (`functionof(..., t = some_tuple_expr)`),
in which case the reified function takes a tuple argument.

**Specifying reification boundaries.** Sometimes only a selected part of the ancestor
sub-DAG should be reified. In our example, `e` depends on `c` and `d`, which in turn
depend on `a` and `b`. If we want the function represented by the subgraph that starts
at `a` and `d` — ignoring how `d` was computed from `a` and `b` — we can specify 
*boundary inputs* that stop the ancestor backtrace early:

```flatppl
g = functionof(e, p = a, q = d)     # g: {p, q: Real} → Real
M2 = pushfwd(g, some_measure)       # transform a measure over (p, q)
```

The keyword arguments `p = a, q = d` declare that the trace stops at nodes `a` and `d`,
which become the inputs of `g` under the new names `p` and `q`. The computation from
`a` and `b` to `d` is excluded — `g` only contains the path from `a` and `d` to `e`.

Boundary input specification is all-or-none: either every reified input is
specified explicitly, or none is. Boundary input names must be distinct — a
repeated name is a static error, which likewise forbids a
[lambda](05-syntax.md#lambda-syntax) or [named
function](05-syntax.md#named-functions) from repeating an argument
name. With explicit boundary specification, the
reified function supports positional arguments in addition to keyword
arguments, with positional order determined by the order in which boundary
inputs are specified. Without a boundary specification, inputs are traced
back to the parametric-phase ancestor leaves of the reified expression
(i.e. `elementof` nodes). Fixed-phase ancestors (e.g. `external` and
`load_data`) are closed over instead. The reified function then only supports
keyword arguments, as no argument order can be inferred. A specified boundary
node `a` can be thought of as being substituted with a new node, generated via
`elementof(valueset(a))`, in the reified graph. Substitution applies to all
boundary nodes before the ancestor trace runs, so a boundary node whose only
paths to the output pass through another boundary node becomes disconnected
from the output in the substituted graph — the resulting callable is constant
in that input. This is permitted, not an error, and is what enables
hierarchical-model composition (see
[Kernels and `kernelof`](#sec:kernelof)).

The function argument names do not have to differ from the boundary node names:

```flatppl
h = functionof(e, a = a, d = d)     # h: {a, d: Real} → Real
```

The resulting function `h` now has arguments named `a` and `d`, but these are local
to the function and decoupled from the original nodes `a` and `d`.

Boundary inputs may instead be listed as bare module binding names and placeholders:

```flatppl
h = functionof(e + _x_, a, d, _x_)
```

is a surface-form shorthand for

```flatppl
h = functionof(e + _x_, a = a, d = d, x = _x_)
```

This shorthand applies to `kernelof` as well.

In boundary-list order, a module binding `a` expands to `a = a`, and a placeholder
`_x_` expands to `x = _x_`. Derived names must be legal argument names and distinct.

Boundary inputs are given either all as bare names or all as keyword arguments;
mixing the two forms is a static error. A record or tuple expression in this position
is a single node, not a boundary list: `functionof(e, (a = a, b = b))` and
`functionof(e, (a, b))` are static errors. The shorthand is a surface rewrite with no
separate [FlatPIR](11-flatpir.md#reified-callables) form.

**Identity law.** `functionof(f(a, b, ...), a = a, b = b, ...)` and
`functionof(f(a, b, ...), a, b, ...)` are equivalent to fixed `f` when all its inputs
are required and non-variadic, and the reification preserves their names, order,
positional eligibility, and domains. The inner application must bind each boundary
node to its corresponding input.

**Lambda notation.** A lambda function is a shorthand notation for `functionof`
with placeholders. A single-argument lambda is written `arg -> expr`; two or
more arguments are listed in parentheses: `(arg1, arg2, ...) -> expr` (the
single-argument parenthesised form `(arg) -> expr` is not valid).

Either form resolves to `functionof(expr', arg1 = _arg1_, ...)`, where
`expr'` is `expr` with every
free occurrence of each `arg_i` rewritten to the placeholder `_arg_i_`.
Inside the body, `arg_i` refers to the lambda's input, not to any module
binding of the same name. There is no nullary lambda. A lambda body must not
itself be a lambda: a curried form such as `x -> y -> x + y` is a static error
under the [placeholder scoping rule](#placeholders-and-holes).

For example, `x -> 2 * x + 1` is equivalent to `functionof(2 * _x_ + 1, x = _x_)`, and `(x, y) -> x * y + 1` is equivalent to
`functionof(_x_ * _y_ + 1, x = _x_, y = _y_)`.

#### <a id="sec:kernelof"></a>Kernels and `kernelof`

`kernelof(x, kwargs...)` reifies (typically stochastic) value nodes to Markov
kernels. `kwargs...` is a boundary specification in either form (see
[above](#sec:functionof)). `x` must not be a measure. `kernelof(x, kwargs...)` is equivalent to
`functionof(lawof(x), kwargs...)` interpreted within the reified subgraph
delimited by `kwargs` — the boundary substitution applies before the inner
`lawof` is interpreted, so an enclosing `kernelof` boundary scopes what the
inner `lawof` marginalizes over.

**Identity law.** `kernelof(draw(K(a, b, ...)), a = a, b = b, ...)` and
`kernelof(draw(K(a, b, ...)), a, b, ...)` are equivalent to fixed `K` under the
same input-interface conditions as the [`functionof` identity law](#sec:functionof).

Consider this Bayesian example:

```flatppl
theta1 ~ Normal(mu = 0.0, sigma = 1.0)
theta2 ~ Exponential(rate = 1.0)
a = 5.0 * theta1
b = abs(theta1) * theta2
obs ~ iid(Normal(mu = a, sigma = b), 10)

joint_model = lawof(record(theta1 = theta1, theta2 = theta2, obs = obs))
prior_predictive = lawof(record(obs = obs))
prior = lawof(record(theta1 = theta1, theta2 = theta2))
forward_kernel = kernelof(record(obs = obs), theta1, theta2)
```

Here we define

- `joint_model`: the joint probability distribution over parameters and observation.
  `joint_model` is equivalent to `jointchain(prior, forward_kernel)`.

- `prior_predictive`: the probability distribution of the observation obtained by
  marginalizing over `theta1` and `theta2` — they are internal stochastic nodes in
  the traced sub-DAG, not boundary inputs, so `lawof` integrates them out.
  `prior_predictive` is equivalent to `kchain(prior, forward_kernel)`.

- `prior`: the probability distribution of the parameters `theta1` and `theta2`.

- `forward_kernel`: the Markov kernel of the forward model; it maps values for
  `theta1` and `theta2` to probability distributions of the observation.

The same four objects can be expressed equivalently in pure measure algebra,
without `draw` or `lawof`:

```flatppl
theta1 = elementof(reals)
theta2 = elementof(posreals)
a = 5.0 * theta1
b = abs(theta1) * theta2
obs_dist = joint(obs = iid(Normal(mu = a, sigma = b), 10))

prior = joint(theta1 = Normal(mu = 0.0, sigma = 1.0),
              theta2 = Exponential(rate = 1.0))
forward_kernel = functionof(obs_dist)
joint_model = jointchain(prior, forward_kernel)
prior_predictive = kchain(prior, forward_kernel)
```

Here `forward_kernel` is built directly from the measure-valued expression
`obs_dist` via `functionof` (see [above](#sec:functionof-measure)), and
`joint_model` and `prior_predictive` are assembled from `prior` and
`forward_kernel` using measure combinators.

**Reification with interdependent boundary nodes.** Reification places
no constraint on the DAG-dependency structure among the chosen boundary
nodes: a boundary may be an ancestor or descendant of another.
Substitution (see [reification boundaries](#sec:functionof)) replaces
every designated node with a fresh independent input *before* the
ancestor trace runs, so original dependencies between boundaries are
erased and the reified callable takes all of them as independent inputs.
A boundary whose only paths to the output went through another boundary
then has no occurrence in the lowered body — the callable is constant
in that input.

The eight-schools model (D. Rubin, 1981) is a typical instance:

```flatppl
mu ~ Normal(0, 5)
tau ~ normalize(truncate(Cauchy(0, 5), interval(0, inf)))
theta ~ iid(Normal(mu, tau), J)
y ~ Normal.(theta, std_errs_data)

prior = lawof(record(mu = mu, tau = tau, theta = theta))
forward_kernel = kernelof(record(y = y), mu, tau, theta)
joint_model = jointchain(prior, forward_kernel)
```

After substitution, `mu`, `tau`, `theta` are independent inputs of
`forward_kernel`. In this specific example `y` depends only on `theta`, so
the output of `forward_kernel` does not depend on `mu` or `tau`.

**Reification and module scope.** `functionof` and `kernelof` reify within the
current module only: a parametric value reached through a loaded-module
reference cannot become an input — neither by the automatic trace nor as an
explicit boundary node — so such a reification is a static error. A loaded
module's callables and fixed values may be used in the reified DAG (applied,
or closed over); only taking a cross-module
parametric value as an input is disallowed.

Note that `lawof` reifies a measure, which has no input list, so it is
unrestricted — a measure may reference cross-module values, keeping the identity
law intact across module boundaries. A reified measure that has a parametric
dependency on a node defined in another module cannot then be reified to a
kernel, due to the restriction above.

### Interface adaptation

FlatPPL provides `relabel` for structural renaming of outputs. At the value level,
`relabel` assigns or renames fields on scalars, arrays, records, and tables:

```flatppl
v = relabel([1.0, 2.0, 3.0], ["x", "y", "z"])
# equivalent to:
v = record(x = 1.0, y = 2.0, z = 3.0)
```

and renames record fields and table columns:

```flatppl
v = relabel(record(a = 1.0, b = 2.0, c = 3.0), ["x", "y", "z"])
# equivalent to:
v = record(x = 1.0, y = 2.0, z = 3.0)
```

and wraps a scalar into a single-field record:

```flatppl
v = relabel(1.0, ["x"])
# equivalent to:
v = record(x = 1.0)
```

The same output-side renaming lifts directly to sets, functions, measures, and kernels:

```flatppl
named_S = relabel(cartpow(reals, 3), ["x", "y", "z"])
named_f = relabel(f, ["x", "y", "z"])
named_M = relabel(M, ["x", "y", "z"])
named_K = relabel(K, ["x", "y", "z"])
```

For functions, `relabel(f, names)` is post-composition with `relabel` on the function
result; for measures it is equivalent to `pushfwd(fn(relabel(_, names)), M)`; for kernels it acts on the output measures.

### Function composition and annotation

**`fchain(f1, f2, f3, ...)`** composes deterministic functions left-associatively:
`fchain(f1, f2, f3)(x)` equals `f3(f2(f1(x)))`.

If auto-splatting applies, a record returned by `f1` supplies the matching named
inputs of `f2`. Otherwise, `f2` receives the record whole.
`fchain` is the deterministic analogue of
[`kchain`](06-measure-algebra.md#dependent-composition).

**`bijection(f, f_inv, logvolume)`** annotates a function `f` with its inverse
`f_inv` and the log-volume-element `logvolume` of the forward map. The result is
semantically identical to `f`, but engines can use the inverse and volume element when
computing densities of pushforward measures. `logvolume` may be a function or a scalar
(`0` for volume-preserving maps). See [pushfwd](06-measure-algebra.md#transformation-and-projection)
for examples.

### Placeholders and holes

#### Placeholder variables

Creating functions and kernels with boundary inputs via `functionof` and `kernelof`
requires the creation of unique global variable names. Placeholder variables are
special variable names of the form `_name_` (leading and trailing underscore)
that are local to a `functionof(...)` or `kernelof(...)` and can be thought of as
implicitly creating a unique global input via `elementof(anything)`. All
placeholders must appear both in the expression to be reified and in the boundary
inputs.

For example

```flatppl
f = functionof(_a_ * b + _c_, a = _a_, c = _c_)
```

is equivalent to:

```flatppl
_tmp1 = elementof(anything)
_tmp2 = elementof(anything)
f = functionof(_tmp1 * b + _tmp2, a = _tmp1, c = _tmp2)
```

Placeholders are **not** holes (see below). An expression with placeholders like
`_a_ * b + _c_` must *not* appear outside of a `functionof(...)` or `kernelof(...)`.

**Scoping rule.** The scope of a placeholder is the nearest enclosing `functionof` or
`kernelof`. The same placeholder name may appear in different scopes without conflict:

```flatppl
functionof(functionof(_a_ * b, a = _a_)(some_value) + _a_, a = _a_)
```

A placeholder in an inner `functionof` or `kernelof` **must** be bound there, so this code is invalid:

```flatppl
# DISALLOWED:
functionof(functionof(_a_ * b + _c_, a = _a_)(some_value) + _d_, c = _c_, d = _d_)
```

#### Holes and `fn`

The reserved name `_` denotes a **hole** — a position in a deterministic expression where
an argument is not yet supplied. Holes are only valid inside the special operation `fn(...)`, which delimits the
scope of hole lowering. The form `fn(expr)` wraps a hole expression and produces an
anonymous function whose parameters are the holes in `expr`, in strict left-to-right
reading order. This is analogous to the $f(\cdot, b)$ notation used in mathematics to
denote a function with a free argument.

Each `_` introduces a distinct positional parameter, named `arg1`, `arg2`, ... in
left-to-right reading order. These names are normative and may be used as keyword
arguments. Holes do not inherit keyword names from enclosing call positions.

Note: Holes work differently than placeholders (see above).

A single hole, resulting in a one-argument function:

```flatppl
neg = fn(0 - _)
poly = fn(polynomial(coefficients = cs, x = _))
```

The trivial case `fn(_)` returns its argument unchanged.

Multiple holes — left-to-right positional order:

```flatppl
g = fn(f(_, b, _))
h = fn((_ / _) ^ 2)
```

Each `_` is distinct: `fn(_ * _)` multiplies two different inputs rather than squaring one.
Use placeholders if arguments need to appear in the expression more than once, e.g. `functionof(_x_ * _x_, x = _x_)`.

**Lowering.** `fn(expr)` lowers to a `functionof` with placeholder variables. For example

```flatppl
g = fn(f(_, b, _))
```

lowers to

```flatppl
g = functionof(f(_arg1_, b, _arg2_), arg1 = _arg1_, arg2 = _arg2_)
```

which in turn lowers to

```flatppl
_tmp1 = elementof(anything)
_tmp2 = elementof(anything)
g = functionof(f(_tmp1, b, _tmp2), arg1 = _tmp1, arg2 = _tmp2)
```

A `fn` body must not read a placeholder of an enclosing reification:
`functionof(broadcast(fn(_ * _s_), _v_), s = _s_, v = _v_)` is a static error
under the [placeholder scoping rule](#placeholders-and-holes), because
`fn(...)` lowers to its own `functionof`.

### <a id="sec:broadcasting"></a>Broadcasting

`broadcast(f_or_K, name = array, ...)` or
`broadcast(f_or_K, array, ...)` maps a function or kernel elementwise over
arrays and row-wise over tables, each row reaching the callable as a record by the
ordinary [calling convention](#sec:calling-convention); a table that is the only
positional operand supplies its columns by name to a callable that does not accept a lone
positional argument. Keyword arguments bind inputs by name. If the callable has a declared
positional order, positional binding is also permitted.

*Dot-syntax.* As a concise shorthand for `broadcast`, FlatPPL provides
dot-call notation `f.(args)` and dot-operator notation `a .op b`, following
the elementwise dotted operators of MATLAB and the broadcasting dot syntax of
Julia. `f.(<args>)` lowers to `broadcast(f, <args>)` and supports calls
with positional and keyword arguments. So `Normal.(means, sigmas)` is
syntactic sugar for `broadcast(Normal, means, sigmas)`. A dotted binary
operator `a .op b` lowers to `broadcast(opfn, a, b)` and a dotted unary
operator `.op x` to `broadcast(opfn, x)`, where `opfn` is the function the
plain operator lowers to. So `A .+ B` lowers to `broadcast(add, A, B)`
and `.! X` lowers to `broadcast(lnot, X)`. The following examples show both
explicit `broadcast` calls and the equivalent dot-notation.

Deterministic broadcast with a named function:

```flatppl
b = 2 * a + 1
f = functionof(b, a)
C = broadcast(f, a = A)
```

```flatppl
b = 2 * a + 1
f = functionof(b, a)
C = f.(a = A)
```

With positional argument binding:

```flatppl
C = broadcast(f, A)
```

```flatppl
C = f.(A)
```

Using an anonymous function:

```flatppl
C = broadcast(fn(2 * _ + 1), A)
```

```flatppl
C = fn(2 * _ + 1).(A)
```

Multi-input broadcast:

```flatppl
d = a * x + b_param
g = functionof(d)
E = broadcast(g, a = slopes, x = points, b_param = intercepts)
```

```flatppl
d = a * x + b_param
g = functionof(d)
E = g.(a = slopes, x = points, b_param = intercepts)
```

Stochastic broadcast — kernel over array, producing an array-valued measure:

```flatppl
K = fn(Normal(mu = _, sigma = 0.1))
D ~ broadcast(K, A)
```

```flatppl
K = fn(Normal(mu = _, sigma = 0.1))
D ~ K.(A)
```

*Return type:*

- `broadcast(function, ...)` returns an **array value**, except for the record and
  tuple results described below.
- `broadcast(kernel, ...)` returns an **array-valued measure**: the independent product
  measure of the kernel applications at each array position.

The stochastic case returns a single product measure, not an array of measures. This respects
the rule that measures are not stored inside arrays or records while still enabling
vectorized stochastic model building.

*Independence is explicit:* Kernel broadcast means independent elementwise lifting. It
does not cover dependent sequential kernels, autoregressive chains, or coupled array
structure. For those, use [`markovchain`](06-measure-algebra.md#markovchain) or
[`kscan`](06-measure-algebra.md#kscan), or `jointchain` or `kchain` with explicit indexing.

*Collection arguments:* FlatPPL does not automatically insert leading or trailing
dimensions for array arguments, unlike some other languages. It does, however,
automatically expand singleton dimensions: All collection arguments (arrays and
tables) must have the same number of axes. Tables count as having one axis
(the table's rows) here. Along each axis, all collections must have the same
size or be singular (size one). Size-one array axes are implicitly expanded by
repetition to match the size of the other collection arguments along these axes.
A size-one axis expanded against a zero-length axis yields length 0. `addaxes` (see [array operations](07-functions.md#array-and-table-operations))
may be used to reshape all input arrays to the same number of axes.

For example, given a function `f`, a matrix `A` and a vector `b`

```flatppl
C = broadcast(f, A, addaxes(b, 1, 0))
```

behaves like NumPy-style broadcasting, while

```flatppl
C = broadcast(f, A, addaxes(b, 0, 1))
```

behaves like Julia-style broadcasting.

*Non-collection inputs:* Scalar values, functions, kernels, measures and
likelihood objects are allowed as broadcasting inputs, they are simply not
iterated over but held constant while collection arguments are iterated over.
If there are no collection arguments, `broadcast` behaves like a single
function or kernel call.

*Disallowed inputs:* Records and tuples are not allowed as operands of `broadcast`.

*Tuple-returning callables:* if `f` returns a tuple, `broadcast(f, ...)` returns a
tuple of arrays (componentwise), not an array of tuples.

*Record-returning callables:* with collection operands, `broadcast(f, ...)`
collects record results row-wise into a table, with the record's fields as columns
(nested records become nested tables). This requires one broadcast axis;
multiple axes are a static error.

**`broadcasted(f)`** returns a callable that is equivalent to applying `broadcast` to
`f`: `broadcasted(f)(args...)` is equivalent to `broadcast(f, args...)`, its arguments
being operands of `broadcast` rather than arguments of `f`.

### <a id="reductions"></a>Folds and scans

**`reduce(f, xs)`** is a fold over `xs` using the binary associative function
`f`, called positionally as `f(acc, next)`. For a vector
`xs = [x1, x2, ..., xn]`, it computes `f(...f(f(x1, x2), x3)..., xn)`.
For a table, `xs` is traversed row-wise and `f` takes two records (the
accumulator and the next row). The first element (or row) is used as the
initial accumulator value, so `xs` must be non-empty and `f` must return a
value of the same type as the elements (or rows) of `xs`. Since `f` is
required to be associative, implementations may evaluate in parallel.
Unlike `broadcast`, `reduce` accepts only a deterministic function `f`,
not a kernel.

With [explicit parameters](#sec:callback-parameters), `reduce(f, xs, p)` calls
`f(acc, next, p)`, which must be associative for each `p`.

**`scan(f, init, xs)`** is a left scan over `xs` using the binary function `f`
with explicit initial accumulator `init`. `f` is called positionally as
`f(acc, next)`: the running accumulator (of the type of `init`) and the next
element of `xs` (or row record, for tables), returning the new accumulator
value of the same type as `init`. Output entry `i` is
`f(...f(f(init, x1), x2)..., xi)`, i.e. the accumulator after consuming
`xs[i]`; the result has the same length (or row count) as `xs` and does not
include `init` itself. `f` must be a deterministic function, not a kernel.

The form `scan(f, init, xs, p)` uses the same
[explicit parameter rule](#sec:callback-parameters).

### <a id="sec:aggregate"></a>Multi-axis aggregation

`aggregate(f_reduction, output_axes, expr)`
generalizes vector reductions to multi-axis tensor contraction, as a
generalization of Einstein summation.

`aggregate` evaluates `expr` at every combination of values of its named axes
and reduces the resulting scalars by `f_reduction` along the axes that do not
appear in `output_axes`, yielding an array of the shape declared by
`output_axes`.

- `f_reduction`: an order-invariant vector-to-scalar reduction — i.e. a
  function $f: S^n \to S$ where `f_reduction(v)` is invariant under
  permutations of `v`. The eligible built-ins are `sum`, `prod`, `mean`,
  `var`, `std`, `maximum`, `minimum`, `median`, `lany` and `lall`.
- `output_axes`: an [axis list](05-syntax.md#axis-names) of distinct axis
  names `[.name1, .name2, ...]` listing the retained axes in output order.
  Repeated names are a static error. The empty axis list `[]` is legal and
  denotes full reduction to a scalar.
- `expr`: an expression in which array indexing may contain axis
  names, like `A[.i, 1, .j]` or `get(A, .i, 1, .j)`. Every axis
  name in `output_axes` must occur at least once in `expr`; any further
  axis names occurring in `expr` are reduced over with `f_reduction`. All
  array dimensions indexed with the same axis name must have the same length.

Examples:

```flatppl
A = rowstack([[1, 3, 5], [9, 5, 1]])
B = rowstack([[1, 0], [0, 1], [1, 1]])

# Matrix multiplication
C = aggregate(sum, [.i, .k], A[.i, .j] * B[.j, .k])
# → C = [[6, 8], [10, 6]]

# Weighted sum of squared differences, reducing over .j
w = [1, 2, 1]
D = aggregate(sum, [.i, .k], (A[.i, .j] - B[.j, .k])^2 * w[.j])
# → D = [[34, 25], [114, 113]]

# Column-wise variance of a matrix
V = aggregate(var, [.j], A[.i, .j])
# → V = [32, 2, 8]

# Row-wise sum with one fixed column
S = aggregate(sum, [.i], A[.i, 1])
# → S = [1, 9]

# Product over .j of (A + B) entries: prod-reduction over two matrices
P = aggregate(prod, [.i, .k], A[.i, .j] + B[.j, .k])
# → P = [[36, 24], [100, 108]]
```

Axis names are lexically scoped to the enclosing `aggregate(...)` and are
not values; see [axis names](05-syntax.md#axis-names) for the surface rules.

*`:=` notation.* As a shorthand for sum-`aggregate`, FlatPPL provides
`result[.name1, .name2, ...] := expr`, equivalent to
`result = aggregate(sum, [.name1, .name2, ...], expr)`. The bracketed
axis list may be empty for full reduction to a scalar.

So

```flatppl
D[.i, .k] := (A[.i, .j] - B[.j, .k])^2 * W[.j]
```

lowers to

```flatppl
D = aggregate(sum, [.i, .k], (A[.i, .j] - B[.j, .k])^2 * W[.j])
```

and the scalar (full-reduction) case

```flatppl
s[] := A[.i] * B[.i]
```

lowers to

```flatppl
s = aggregate(sum, [], A[.i] * B[.i])
```

`aggregate` composes cleanly with `functionof` as the namespace of axis names
is local to the enclosing `aggregate` and the namespace of placeholders is
local to the enclosing `functionof`:

```flatppl
mymatmul = functionof(
    aggregate(sum, [.i, .k], _A_[.i, .j] * _B_[.j, .k]),
    A = _A_, B = _B_
)
```

**Relationship to broadcasting.** Aggregation overlaps with broadcasting
when no reduction takes place. For example, given

```flatppl
v = some_vector
A = some_matrix  # with first axis of same length as v
B = addaxes(v, 0, 1)
```

an aggregation (using
[singleton-axis indexing](07-functions.md#field-and-element-access))

```flatppl
aggregate(f_reduction, [.i, .j], A[.i, .j] * B[.i, !])
```

is equivalent to

```flatppl
broadcast((a, b) -> a * b, A, B)
```

for every eligible `f_reduction` that is the identity on a one-element
input; `var` and `std` are undefined over a single element, and `lany` and
`lall` require boolean input.

### <a id="sec:metricsum"></a>Metric-aware Einstein summation

**`metricsum(metric, output_axes, expr)`** is a metric-aware variant of
sum-`aggregate` for tensor expressions with upper (contravariant)
and lower (covariant) indices.

**Variance-marked axis names** are required inside `metricsum`:
`.<name>^` denotes an upper-index and `.<name>_` denotes a lower-index axis
(see [axis names](05-syntax.md#axis-names)). Axis-names with variance markers
are lexically scoped to the enclosing `metricsum`.

**All-contravariant canonical storage.** Outside `metricsum`, arrays carry no tensor metadata and are interpreted to contain the elements of the
all-contravariant tensor. So a vector `v` outside of `metricsum` represents $v^\mu$, and `v[.mu^]` inside of `metricsum` accesses the stored vector
entries directly. Likewise the array `metric` stores the elements of the contravariant tensor $g^{\mu\nu}$. So within `metricsum`, the
covariant vector `v[.mu_]` accesses `v` transformed via the metric:
$v_\mu = g_{\mu\nu} v^\nu$, where $g_{\mu\nu}$ is equivalent to the contents
of `inv(metric)`. 

**The `metric` argument** is interpreted as upper-upper $g^{ij}$, consistent
with the rule above. It must be a square, symmetric, and invertible rank-2
array. Lower-index access of the metric (`metric[.i_, .j_]`) denotes the
inverse $g_{ij}$; mixed access (`metric[.i^, .j_]`) denotes the Kronecker
delta $\delta^i{}_j$.

**Output variance** specifies the variance of the *components computed*
by `expr`, not the stored layout. The actual result returned by `metricsum`
is automatically raised to all-upper canonical storage. Reading the result later inside another
`metricsum` with the same metric recovers the originally defined
components.

*`:=` notation.* As a shorthand, `metric: result[output_indices...] := expr` lowers to `result = metricsum(metric, [output_indices...], expr)`.

**Expression restrictions.** `metric` itself and all arrays indexed with
co-/contravariant axis names in `expr` must be arrays of scalars. `expr` must produce scalar values for all combinations of axis index values.

**Static checks.** Every repeated non-output index in `expr` must occur
exactly twice — once upper and once lower; every output index must
occur in `expr` with the same variance and may not also be contracted;
bare neutral aggregate axes (`.i` without a variance marker) are not
allowed inside `metricsum`. A non-output index occurring once is legal and is
summed over by the lowering below. Its variance is therefore semantically
significant, and the result is coordinate-dependent rather than tensorial.

**Equivalence to `aggregate` under identity metric.** `metricsum(eye(n), ...)`
is equivalent to an `aggregate(sum, ...)` with co-/contravariant axis names
replaced by `aggregate` axis names.

**Lowering to `aggregate`.** Each `_` (lower-variance) axis name in
`expr` becomes an `inv(metric)` contraction; each `_` output axis
becomes a `metric` contraction after the sum, raising the result to
all-upper canonical storage. The whole lowering may be expressed as a
single `aggregate(sum, ...)` with metric factors inlined, or as a chain
that precomputes mixed-variance intermediates as common subexpressions;
both forms are semantically equivalent.

**Example.** Composition of three Lorentz transformations
$L^\mu{}_\rho = L_1{}^\mu{}_\nu \, L_2{}^\nu{}_\sigma \, L_3{}^\sigma{}_\rho$
as (1,1)-tensors, under metric `g`:

```flatppl
g: L[.mu^, .rho_] := L1[.mu^, .nu_] * L2[.nu^, .sigma_] * L3[.sigma^, .rho_]
```

Equivalent non-shorthand form:

```flatppl
L = metricsum(g, [.mu^, .rho_],
    L1[.mu^, .nu_] * L2[.nu^, .sigma_] * L3[.sigma^, .rho_])
```

Lowering to `aggregate`, inline metric insertion:

```flatppl
__g_down = inv(g)
L = aggregate(sum, [.mu, .rho_up],
    L1[.mu, .a] * __g_down[.a, .nu] *
    L2[.nu, .b] * __g_down[.b, .sigma] *
    L3[.sigma, .c] * __g_down[.c, .rho] *
    g[.rho, .rho_up]
)
```

Lowering to `aggregate`, precomputed mixed-variance intermediates:

```flatppl
__g_down = inv(g)
__L1_mixed = L1 * __g_down
__L2_mixed = L2 * __g_down
__L3_mixed = L3 * __g_down
__L_mixed = aggregate(sum, [.mu, .rho],
    __L1_mixed[.mu, .nu] * __L2_mixed[.nu, .sigma] * __L3_mixed[.sigma, .rho]
)
L = __L_mixed * g
```

### Lowered linear form

A FlatPPL module admits a stable lowering to a linear SSA-style core form in which
every non-atomic subexpression is bound to an auto-generated unique name (see
[Placeholders and holes](#placeholders-and-holes) for the lowering stages). In the
resulting form, every binding's right-hand side is either a literal or a function call:
`name = c` or `name = f(name, ...)`. Operators, indexing, field access, and array
literals all desugar to function calls (`add`, `get`, `vector`, etc.), giving the core
form a uniform shape. This is a semantic property of FlatPPL modules; it is independent
of the surface syntax.

### <a id="sec:std-modules"></a>Standard modules

FlatPPL's core built-ins aim to be domain-neutral. Functionality and vocabulary
more specific to particular disciplines is provided via standard modules that
are not part of `base`.

Standard modules are versioned independently from FlatPPL itself, and loaded via
**`standard_module(name, compat)`**. The names of standard modules are official
and coordinated; `compat` is a compatibility version string with the same semantics
as [`flatppl_compat`](#flatppl-version-compatibility) (see below). `standard_module`
only accepts positional arguments, not keyword arguments.

For example:

```flatppl
hepphys = standard_module("particle-physics", "0.1")
peak = hepphys.CrystalBall(m0 = 125.0, sigma = 2.0, alpha = 1.5, n = 3.0)
```

See section [Standard modules](09-standard-modules.md#sec:standard-modules) for the
current set of FlatPPL standard modules.

**Engine support.** FlatPPL engines are not required, but encouraged, to
implement all standard modules if feasible on the given platform.

### <a id="sec:modules"></a>Module composition

A FlatPPL module is a flat namespace of named bindings (see above). Modules can load
other modules written in FlatPPL though, to make models composable:

**`load_module(source)`** loads a FlatPPL file and returns a module reference.

`source` may be a file path or a URL (see [Remote file caching](#sec:url-cache)).

In the canonical syntax, bound names in the loaded module are accessed via dot syntax:

```flatppl
sig_module = load_module("signal.flatppl")
bkg_module = load_module("background.flatppl")

sig_model = sig_module.model
bkg_model = bkg_module.model
```

Access to loaded modules is not transitive: The loading module may access names
in the loaded module, but not names in modules loaded by that module, so `sig_module.model`
is valid but `sig_module.some_other_module.some_name` is not.

**Load-time substitution.** `load_module` may also be called with keyword arguments to substitute
explicit input nodes of the loaded module:

```flatppl
sig_module = load_module("signal_channel.flatppl", mu = signal_strength, theta = nuisance)
```

The left-hand side of each keyword argument must refer to an input of the loaded module.
The phase of this input determines what it can be bound to on the right-hand side:

- `external` inputs of the loaded module may only be bound to **fixed** values in the
  loading module.
- `elementof` inputs of the loaded module may only be bound to **parametric** values
  in the loading module.
- No other kinds of nodes in the loaded module may be bound to nodes in the loading module.

Value sets must be compatible in both cases, so the computational structure of the
loaded module is not modified.

<a id="stochastic-boundary"></a>**Stochastic boundary.** Only bindings of `fixed` or `parametric` phase in the
loaded module are accessible from the loading module (`module.name`). Bindings of
`stochastic` phase — direct draws or values with `draw` ancestors that have not
been reified via `lawof`/`kernelof` — are invisible to the loading module. This
preserves referential transparency and avoids semantic ambiguity when two loaded
modules load a common third module.

**Path resolution.** Relative file paths in `load_module(...)` are resolved relative to the directory
of the FlatPPL file containing that `load_module(...)` call, not the host process's working
directory. For embedded FlatPPL code, relative paths are resolved relative to the directory of the source file containing the embedded FlatPPL code block. The forward slash `/` is the mandatory path separator
on all platforms. Parent-directory traversal via `..` is allowed.
Outside a bundle, absolute file paths are permitted but discouraged, as they prevent relocatable model repositories.

**Aliasing** is just assignment: `sig_model = sig_module.model` creates a local alias — a
reference to the same underlying object in the loaded module's DAG, not a clone. Two
`load_module` calls with the same source and substitutions denote the same module, so
binding each to a name is equivalent to loading once and aliasing the module reference.

**Bundles.** `source` may be a bundle holding a main FlatPPL module file and
its module and data dependencies. If `source` is a directory, `load_module`
loads its root `main.flatppl` (which will typically itself use `load_module` and
`load_data` to load dependencies located under that directory). If `source`
is a ZIP file (extension `.zip`; `.flatppl.zip` recommended where practical), it
loads `main.flatppl` from the archive root. If there is no root
`main.flatppl` in the archive, but the archive's sole top-level entry is a
directory containing a `main.flatppl`, it is loaded from there. A missing
`main.flatppl` is an error.

Within a bundle (directory or ZIP), file paths in `load_module`, `load_data` and
the `structure` of `remote_module` must be relative and, after resolving symbolic
links, remain within the canonical bundle root. ZIP entries with absolute names
or `..` segments are rejected before extraction or resolution.

### <a id="sec:remote-modules"></a>Remote modules

A **remote module** is a module whose objects are provided by a **service**: a
program that evaluates them on request, on the same host or elsewhere. The
service may be a FlatPPL engine, or a wrapper around a simulator, a fitted
model or a native likelihood that has no FlatPPL body. A model loads a remote
module, composes its objects with local ones, and evaluates the result through
[remote queries](#sec:remote-queries).

**Note:** Remote modules are preliminary and subject to change. They are not
part of FlatPPL semantic versioning yet. The binary FlatPIR encoding of
structure artifacts and the protocol between engines and services are to be
specified in further sections; this section defines the language constructs
and the rules for engines and services that follow from them.

**`remote_module(service, structure, substitutions...)`** loads a remote module
and returns a module reference.

- `service` is a string literal: a **service name** matching
  `^[A-Za-z][A-Za-z0-9_-]*$`, which host configuration maps to a service
  binding, or a **service URL** with scheme `wss`, `ws` or `tcp` (see
  [services and approvals](#sec:services)). Any other value is a static error.
- `structure` is the source of the module's
  [structure artifact](#sec:structure-artifacts): a file path or URL, resolved
  with the rules of `load_module` (path resolution, bundles,
  [remote file caching](#sec:url-cache)), or the set `anything` (see
  [discovery](#sec:remote-discovery)).
- `substitutions` are keyword arguments binding the `external` inputs of the
  structure module to fixed values of the loading module, as in load-time
  substitution. Every `external` input of the structure module must be
  substituted.

Loading, analysing and compiling a model never contacts a service. The
structure artifact alone determines the module's interface; a service is
contacted only when a remote query is registered or evaluated.

The module reference follows the rules of [module composition](#sec:modules);
two `remote_module` calls with the same service, structure and substitutions
denote the same module. All bindings of a remote module have fixed phase.

#### <a id="sec:structure-modules"></a>Structure modules

A **structure module** describes the objects a service provides. It is a
FlatPPL module with these restrictions:

- Every binding has fixed phase. `elementof`, `draw`, `load_module`,
  `load_data` and `remote_module` do not occur, and `inputs` and `outputs` are
  not bound.
- The objects the service evaluates are declared with the
  [opaque declarations](#sec:opaque-declarations) below, each as the direct
  right-hand side of a public binding. Opaque declarations occur in structure
  modules only; in any other module they are a static error.
- The arguments of an opaque declaration are fixed-phase expressions that do
  not depend on an opaque object.

A structure module may contain `external` inputs (substituted at
`remote_module`, for example to set a dimension), fixed computation over the
declared objects and built-ins (a prior predictive `kchain(prior, forward)`
published next to the kernel `forward`), [presets](03-value-types.md#presets),
[doc-comments](#sec:documentation), `flatppl_compat` and `standard_module`
imports.

A structure module is authored as FlatPPL and published as a structure
artifact. A service that is a FlatPPL engine may derive the structure of a
model it hosts from the model's public bindings: functions, kernels, measures
and likelihoods become opaque declarations with the inferred interface, mass
class and reference measure, while data loaded by the model stays with the
service and is reached through the likelihoods bound to it.

#### <a id="sec:opaque-declarations"></a>Opaque declarations

An **opaque object** has a declared interface and no FlatPPL body. Four special
operations declare opaque objects; each takes its distinguished inputs
positionally, followed by the optional named input stated:

| Declaration | Object |
|---|---|
| `opaque_function(domain, codomain)` | a function from `domain` to `codomain` |
| `opaque_measure(support, mass)`, optionally `reference = R` | a closed measure with variates in `support` |
| `opaque_kernel(domain, support, mass)`, optionally `reference = R` | a transition kernel from `domain` to measures with variates in `support` |
| `opaque_likelihood(domain)`, optionally `observations = S` | a likelihood object over the parameters in `domain` |

`domain` is a record set `cartprod(name1 = S1, name2 = S2, ...)`. Its fields
are the inputs of the callable, in order, each field's set the input's domain;
the callable has ordered inputs under the
[calling conventions](#sec:calling-convention).
`codomain` and `support` are sets that determine the shape of results and
variates as the `valueset` of [`load_data`](07-functions.md#load_data)
determines the shape of loaded data; `anything` is not admitted.

`mass` is one of the string literals `"normalized"`, `"finite"`,
`"locallyfinite"`, `"null"` and `"unknown"`, naming the
[total-mass class](11-flatpir.md#total-mass-classes) of the measure,
respectively of every measure the kernel generates, uniformly over `domain`.
The service guarantees the declared class.

`reference` is optional: `Lebesgue(support = S)`, `Counting(support = S)` or a
product of these over the components of the variate space
([reference measure for product measures](06-measure-algebra.md#measure-theoretic-foundations)),
with fixed-phase arguments that do not depend on the kernel's inputs.
Declaring it asserts that the measure, respectively every measure the kernel
generates, is absolutely continuous with respect to it; a density the service
evaluates is the density of that measure with respect to `reference`. Without
`reference`, the object has no density: `densityof` or `logdensityof` of it,
or of a composed measure whose density reduces to it, is a static error.

`observations`, optional for `opaque_likelihood`, is the set of the observed
data the likelihood is bound to and gives the likelihood's observation type in
FlatPIR ([`%obstype`](11-flatpir.md#type-categories)); a likelihood that does
not disclose its observations omits it. `logdensityof(L, theta)` of an opaque
likelihood takes the parameter point `theta` as a record with one field per
field of `domain`, as for any [likelihood object](06-measure-algebra.md#likelihoodof).

Opaque objects take part in the measure algebra through their declared
properties: the [measure-algebra operations](06-measure-algebra.md#sec:measure-algebra)
apply with their definitions, and structural reductions terminate at the
opaque object
([density of composed measures](06-measure-algebra.md#density-of-composed-measures)).
An opaque object hides its implementation, not the information it
computes with: a party permitted to evaluate an opaque likelihood learns about
the data behind it from its values.

#### <a id="sec:structure-artifacts"></a>Structure artifacts

A **structure artifact** is the structure module in binary FlatPIR
([intermediate representation](11-flatpir.md#intermediate-representation)),
without `%meta` annotations and with `%doc` forms retained, serialized as a
standalone file with the extension `.flatpirb`. The service publishes it, and
the same bytes, served by the service or stored next to a model, are what
`remote_module` loads; a textual rendering of the artifact, as FlatPIR
S-expressions or as FlatPPL, is for reading and is not a source for
`remote_module`.

**Structure hash.** The SHA-256 digest of the artifact's bytes, exactly as
served, identifies the structure. The engine sends the digest of the artifact
it holds with every registration of a remote query; the service compares it
with the digest of the artifact it serves and refuses a registration that names
another structure. A mismatch is a static error: the engine neither fetches nor
substitutes another structure within the same evaluation. The digest identifies
the published structure, not the service's implementation: a change of an
implementation, of model parameters or of the data behind a likelihood that
leaves the declarations unchanged is invisible to it, and a change of
documentation changes it.

**Validation.** After decoding an artifact, the engine verifies that it is one
well-formed FlatPIR module without `%meta` annotations, that every binding,
public or private, satisfies the structure-module rules, and that the
substitutions supplied by `remote_module` fit the declared `external` inputs. A
failure is a static error. The engine infers the declared interfaces itself,
without contacting the service, and evaluates fixed bindings during validation
only as far as the sets and shapes of the interfaces require.

#### <a id="sec:services"></a>Services and approvals

A model never selects a command or a credential: it names a service, by name or
by URL. A **service name** is resolved by host configuration to a **service
binding**: a program started by the engine and spoken to over its standard
streams, a local socket, or an endpoint URL. A **service URL** names an
endpoint directly: `wss://host[:port]/path` for a
[WebSocket](17-references.md#fette2011) over TLS, `ws://` for a WebSocket
without TLS, and `tcp://host:port` for a direct TCP connection. A service URL
carries no userinfo; one that does is a static error. Which of these a service
offers, and how a connection is authenticated, is part of the protocol; the
rules below govern when an engine may connect at all.

**Approval.** Before connecting to a service binding for the first time,
interactive tooling obtains the user's approval and records it as a marker
`services/<kk>/<key>` in the [cache directory](#sec:url-cache), where `key` is
the SHA-256 of the **resolved binding**: for a URL its scheme, host, port and
path; for a program its executable path and arguments; for a socket its path;
for a configured TCP endpoint its host, port and trusted-network mark (below).
A service name itself is never approved: a change of a name's binding requires
a new approval, and an approved binding may be used by every model the user
runs. Configuration in or below a model's source tree may bind a name to an
endpoint URL or a local socket, subject to the same approval; bindings that
start a program come from configuration elsewhere. The approval text names the
module (file or URL) that requested the connection and states that the
registered part of the model, including constants derived from loaded data,
and every per-call input will be sent to the binding. Non-interactive tooling
connects to approved bindings only, or to all services if the environment
variable `FLATPPL_TRUST_SERVICES` is set; `FLATPPL_TRUST` does not authorize a
connection.

**Channel protection.** A connection that leaves the local host, to any peer
other than a loopback address or a local socket, requires a protected channel:
`wss`, or a tunnel that terminates on the local host, so a `ws` URL addresses
the local host only. The exceptions are a `tcp` URL to a remote host and a
binding the user has marked **trusted-network** in host configuration; they
connect without channel protection after an approval whose text states so, or
under `FLATPPL_TRUST_SERVICES`. On an unprotected connection, nothing protects the
integrity or confidentiality of the structure hash, the registered module, the
inputs or the results against a party on the network. A service itself need
not implement channel protection; a TLS-terminating proxy in front of it, or
SSH port forwarding, provides it.

#### <a id="sec:remote-discovery"></a>Discovery

`remote_module(service, anything)` is well-formed and results in a static error
if an engine tries to use the module. It is a placeholder for tooling that
fetches the structure artifact from the service, stores it under a file name
of the tooling's choosing, and replaces `anything` with that path, as
`load_data(source, anything)` is for data. Engines do not do this as an
automatic step, and the approval rules above apply to the fetch.

#### <a id="sec:remote-queries"></a>Remote queries

A **remote query** is a module with a
[determinization signature](13-determinization.md#sec:determinization-signature)
whose outputs depend on objects of a remote module. The engine determinizes it,
registers the part that depends on the remote module with the service as
binary FlatPIR, together with the structure hash and the substitutions, and
evaluates it by sending input values and receiving output values. Which
operations a service evaluates, and whether it accepts a given module at all,
is a property of the service, advertised as a
[profile](12-profiles.md#sec:profile-specs); an operation on an opaque object
that the service does not support is reported when the query is registered.
Fixed bindings of the registered part that depend on opaque objects are
evaluated by the service.

- **Only values cross the connection.** Inputs are the values of `elementof`
  leaves and promoted fixed bindings, RNG states included; outputs are values.
  Functions, kernels, measures and likelihoods are referenced by name within
  the registered module and never transferred as runtime values, in either
  direction.
- **The registered module names the service's own structure only.** It
  contains no `load_module`, `load_data` or `remote_module`, whatever the
  service's profile admits, and reaches the structure through the registration
  itself.
- **The engine owns its inference.** The engine infers the input and output
  contract of the registered module itself and compares it with the contract
  the service reports; incompatible contracts or differing wire encodings are a
  static error, while different sound inferred
  [annotations](11-flatpir.md#flatpir-meta-annotations) are not by themselves
  incompatible. Received values are checked against their declared shapes and
  sets before use.

How an engine splits a query between local evaluation and one or more services
is not specified. A split preserves the semantics of the whole module: shared
draws remain shared and RNG states are threaded as written
([random value generation](07-functions.md#sec:random)).

#### Example

A detector group publishes the structure below, authored as `detector.flatppl`
and published as `detector.flatpirb`, for a service that wraps a simulation
and holds a recorded run:

```flatppl
%%%
# Detector response

Forward simulation and the likelihood of the recorded run.
%%%
flatppl_compat = "0.1"

n = external(posintegers)   # number of spectrum bins

% Spectrum of `n` bin counts for a parameter point.
forward = opaque_kernel(cartprod(theta1 = reals, theta2 = posreals), cartpow(nonnegintegers, n), "normalized")

% Likelihood of the recorded run; the data stay with the service.
L = opaque_likelihood(cartprod(theta1 = reals, theta2 = posreals), observations = cartpow(nonnegintegers, n))

theta_init = record(theta1 = 0.0, theta2 = 1.0)
```

A model combines the remote objects with a local prior and queries a sample of
the forward simulation and the posterior density:

```flatppl
det = remote_module("detector", "detector.flatpirb", n = 64)

theta1 = elementof(reals)
theta2 = elementof(posreals)
prior = joint(theta1 = Normal(0.0, 1.0), theta2 = LogNormal(0.0, 1.0))
posterior = bayesupdate(det.L, prior)

seed = external(nonnegintegers)
synthetic, _ = rand(det.forward(theta1 = 0.3, theta2 = 1.2), rnginit(seed))

inputs = (theta1, theta2, seed)
outputs = (logdensityof(posterior, record(theta1 = theta1, theta2 = theta2)), synthetic)
```

From the structure artifact and the substitution `n = 64`, the engine infers
that `synthetic` is a vector of 64 non-negative integers and `posterior` a
measure over records with fields `theta1` and `theta2`. The service evaluates
the likelihood against its data, and the simulation with an RNG state it
derives from `seed`. The recorded run never leaves the service, though the
values of `det.L` carry information about it.

### FlatPPL version compatibility

A FlatPPL module may declare which versions of FlatPPL it is compatible with
via the reserved binding `flatppl_compat`:

```flatppl
flatppl_compat = "0.1"
```

The value is a string following Julia-style semantic versioning conventions: for
pre-1.0 versions, the minor version is breaking (`"0.1"` means $\geq$ 0.1.0, $<$ 0.2.0);
for versions $\geq$ 1.0, the major version is breaking (`"1"` means $\geq$ 1.0.0, $<$ 2.0.0).
Multiple ranges are comma-separated and combined with OR:

```flatppl
flatppl_compat = "0.8, 0.9.2, 1.0.0, 2"
```

declares compatibility with versions v0.8.x, v0.9.2 up to (excluding) v0.10, v1.x.y, and v2.x.y.

The declaration is optional. Short-lived models, didactic examples and the like may omit it.
For embedded FlatPPL blocks, version compatibility may be managed at the host-language level
(e.g. via Python or Julia package/environment dependency version bounds on FlatPPL packages).
FlatPPL files of models intended for long-term use, publication or archival should definitely
include a compatibility declaration.

The compatibility declaration of a loaded module is accessible via dot syntax
(like any other bound value in the module): `some_module.flatppl_compat`.

### <a id="sec:documentation"></a>Code documentation

FlatPPL treats documentation as a first-class property of bindings, not as
ambient commentary. **Doc-comments** in surface FlatPPL (`%`, `%%%`; see
section [Syntax](05-syntax.md#documentation)) attach to bindings
and are preserved when lowering to [FlatPIR](11-flatpir.md#documentation).

**Default markup and markup tags.** By default, documentation is written in
Markdown. The markup language can be explicitly selected with a markup tag.
FlatPPL tooling should know how to handle the following tags:

- `%md`/`%%%md`: GitHub-Flavored Markdown with math (`$...$`,
`$$...$$`)
- `%typ`/`%%%typ`: Typst

Markup tags should reflect the canonical file extension of the markup language.

**Attachment.** A doc-comment attaches to at most one binding, in one
of two positions:

- *Leading*: before a FlatPPL binding (only whitespace, newlines and
`;` statement separators between).
- *Trailing*: a single-line `% ...` after a binding's right-hand side,
  on the same line. Block `%%%` forms must not be in trailing position.

Each binding may carry at most one doc-comment (leading or trailing, not
both). Two leading `% ...` lines on the same binding are an error — use
a `%%%` block for multi-line content. A doc-comment that doesn't attach to
a binding is invalid code.

**Module-level documentation.** A doc-comment attached to the
`flatppl_compat` binding serves to document the module itself:

```flatppl
%%%
# Eight-schools model

Hierarchical Normal model after Rubin (1981).
%%%
flatppl_compat = "0.1"
```

**Comments are not documentation.** Plain comments (`#`, `###`) are
discarded at parse time and do not appear in FlatPIR. They are
author-eyes-only notes on the surface source. Anything intended to
outlive the surface file — for tools, for downstream readers via
FlatPIR, or for export to external systems — must use a doc-comment.
([FlatPIR](11-flatpir.md#intermediate-representation) has its own `;` line comments in the
canonical text syntax, but those are reserved for tooling
annotations and do not carry user-written surface comments.)


### <a id="sec:url-cache"></a>Remote file caching

A `load_module(url)` or [`load_data(url)`](07-functions.md#load_data) `source`,
or the `structure` of [`remote_module`](#sec:remote-modules),
may be an `http`/`https` URL rather than a local path. Only `file`, `http` and
`https` URL schemes are allowed; any other scheme is a static error.
A `file://` URL denotes a local path and is not cached. FlatPPL is meant to be
supported by multiple engines and tools in a variety of host languages, and
the design leaves a lot of freedom to individual FlatPPL implementations. But
caching of remote content to local files should be consistent across various
tools and engines, so they should adhere to the following conventions (subject
to change in future FlatPPL versions) and thus use a shared local cache:

**Cache directory.** The main cache directory (referred to below as
`<flatppl-cachedir>`) is set by the environment variable `FLATPPL_CACHEDIR`.
If not set, the following default is used:

* Linux and BSD: A directory `flatppl` directly under the
  [XDG](https://specifications.freedesktop.org/basedir-spec/latest/) cache directory
  (defaults to `$HOME/.cache/flatppl`).
* macOS: `$HOME/Library/Caches/flatppl`
* Windows: `%LOCALAPPDATA%\flatppl`

**Layout and keys.** Under `<flatppl-cachedir>/v1/`:

- `objects/<kk>/<key>.<ext>` holds the fetched URL content. `key` is the
  lowercase-hexadecimal SHA-256 of the request URL with any `#`-fragment removed
  (no other normalization), and `<kk>` is the first two characters of `key`.
  `<ext>` is the requested file's full trailing extension — everything after
  the first `.` in the URL's final path segment — so a multi-part extension is
  kept whole; a final segment with no `.` uses just `<key>`.
  `<ext>` is part of a single filename. It must not be interpreted as a path
  or change the `objects/<kk>/` parent directory. If `<ext>` contains a
  character outside `[A-Za-z0-9._-]`, or exceeds 32 characters, the object is
  stored as `<key>` alone, the same fallback used when the final segment has
  no `.`.
- `objects/<kk>/<key>_meta.json` is a mandatory JSON metadata file with fields
  `url` (the original URL), `resolved_url` (the URL fetched after any
  redirects), `retrieved` (ISO 8601 UTC time), `content_type`, and the HTTP
  validators `etag` and `last_modified` (any may be `null` if the server omits
  it). Readers ignore unknown fields.
- `trust/<kk>/<key>` is a per-URL trust marker — its presence means the URL is
  trusted — keyed by the same `<kk>`/`<key>` as the object. A redirect
  destination has its own marker, keyed by that destination's hash.
- `services/<kk>/<key>` is a per-binding service approval marker (see
  [services and approvals](#sec:services)), keyed by the SHA-256 of the resolved
  service binding.
- `tmp/` holds temporary files during downloads, must be on the same
  filesystem as `objects/` to achieve atomic renames.

The cache is keyed by URL hash; there is no separate index, and `objects/` is its
complete state.

**Resolve and fetch.** To resolve a URL, FlatPPL implementations use the cached
object under the matching hash if present. Otherwise, implementations check if
the URL is trusted (see below), fetch the URL via the temporary directory (see
below for details), and store the URL content in the objects directory under
the URL hash with the file extension added. URL redirects are followed
for download but the hash of the original URL is used in the cache. A fetch
that fails — a network error, a final response whose status is not
`2xx`, or an unresolvable redirect — is an error, and nothing is written to
the cache (no partial object and no metadata). If
`FLATPPL_CACHE_OFFLINE` is set, a cache miss is an error and no URL fetch is
attempted.

**Trust.** Before fetching a URL that has no trust marker, interactive tooling
must obtain the user's approval and then create its `trust/<kk>/<key>` marker.
Non-interactive
tooling must error if a requested URL is not marked as trusted. Each redirect
destination must pass the same scheme and trust checks before the hop is followed.
If the environment
variable `FLATPPL_TRUST` is set, all URLs are trusted implicitly by interactive
and non-interactive tooling, but no trust markers are created.

**Atomicity and concurrent tools.** Content is initially downloaded to the
`tmp/` directory, then fsynced and then atomically renamed into the destination
file under the objects directory. The `_meta.json` file is written the same
way and renamed into place before its content object, so a present `<key>.<ext>`
always has its metadata. Trust markers are created with an exclusive
`O_CREAT | O_EXCL` open. The whole cache is lock-free and `<flatppl-cachedir>`
should be located on a file system that supports atomic renaming. Trust and
approval markers are honoured only in a directory that no other user can write.

**Environment variables.**

| Variable | Effect |
|---|---|
| `FLATPPL_CACHEDIR` | Override the cache directory; used verbatim. |
| `FLATPPL_CACHE_OFFLINE` | Never fetch — a cache miss is an error. |
| `FLATPPL_TRUST` | Trust all URLs implicitly (no prompt; no trust markers created). |
| `FLATPPL_TRUST_SERVICES` | Connect to all services implicitly (no prompt; no approval markers created). |
