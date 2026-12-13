<h1 align="center">
	Vacuous
</h1>
<div align="center">
	A concatenative homoiconic language for language development
</div>

Vacquaes is language that attempts to unify 4 distinct subject areas: Vau Calculus, concatenative style programming, quantitive type theory, and algebraic effects.

The project report can be found [here](Project_Report.pdf)

Our language is a benefit to language developers because it allows one to quickly prototype languages. Our language has type checkers (currently only simply typed lambda calculus, and part of dependently typed lambda calculus) in the standard library. Manipulating programs and their syntax is a first class feature of the language.

Written in Rust to be ⚡blazingly fast⚡  (Author's note: Not actually Rust or blazingly fast)"

# Usage

You can see the language at [a demo here](https://users.wpi.edu/~spande/vacuous.html), or run it from this repo with
```bash
./main.ts
Usage: vacuous --help
       vacuous [--show-stack] [--show-ast] -f/--file FILE -l/--lexer-file FILE
```

Since we have no built-in parser (as it can be implemented within the language), we also decided to jettison a hard-coded lexer. Currently however, there is only one lexer and all the code uses that.
Run like
```bash
# I think most of the examples should be up to date with the language? Though I don't think stlc is.
./main.ts -l lexers/std-lex-rules.jsonc -f examples/SOME_EXAMPLE_67
```
The demo website shows `examples/untyped/fact`. An example with factorial.


Keep in mind that pieces of this are very much a work in progress, and should be taken with a grain of "this isn't done. This is what our general goal is, but this is not the final shape that the language will take":

# Main Features:

## Non-localities

 - {Algebraic effects, Object oriented programming}

 - "Adaptors" come easily. Both from lower to higher frames, and eventually in the bridge to the outside world
 
 - Quoting is an emergent property via "syntactic constructors". This was very weird to realize.
 
 - A "parser" is not needed b/c the tokens are instructions for the frame

 - There is no "language core" at all. 

## Procedural structure can actually play well with linearity

In some languages, (Rust being the most obvious example) resource access is in explicit operation. You can think of all operations like that in terms of "subsequent continuations". Like, at each point that you do an operation, you can think of the subsequent operations as a new function that takes the prior environment as input. 

```js
const l = 1;
// env: {l: 1}
dbg(l);
// env: {}
dbg(l) // No longer accessible!
```
```js
let door: Closed;
// env: {door: Closed}
open(door) // This only works because the door is known to be closed
// env: {door: Open}
open(door) // Compile time error!
```
Simialrly, we can (I think) do [aliasing xor mutability]
```js
const v: Vec = [1, 2, 3]
// This is allowed because it is before the mutable borrow.
const a = v.read() // fine
const b = v.read() // fine
dbg(a, b) // fine
const c = v.mut() // fine
// Not allowed because we got a mutable reference to `v`
const d = v.read() // BAD
// Also, we can no longer read from `a, b`
dbg(a, b) // also BAD but more obviously so.
```

## Type System
The type system of the language is largely based after [ICoC](https://github.com/VictorTaelin/interaction-calculus-of-constructions), though we changed the name "Bri" to "Coa" ("bridge" to "co-annotation") because we actually have something in the language called "bridge".

Within that system, {Pi-types, Sigma-types, Self-types (which can be used to implement induction), Typed functions} are not primitives, and can be constructed with {Ann, Coa}.

Ann and Coa also pair well with Hoare logic. Analgous somewhat to {pre, post} condition. However, because {Ann, Coa} is just a feature within the language, we can perform arbitrary computation with it. Meaning that the {types, conditions} can become arbitrarily complex. This should also play well with the resource logic, allowing for arbitrary complexity at typechecking time for resource usage aswell.

Interestingly, a limitation of dependent types is that (iirc) they play badly with mutability (which is why they don't show up in imperative langs). This is because if you are doing proofs, it's actually considered non-ideal if `2 + 2 = 4` can become `2 + 2 = 5`. And, according to our calculations, `4` is actually a different number than `5` is. 

But because resource access is done explicitly (or at least it should be. The current implementation of this may have escape hatches that are meant to be removed), this is somewhat less of an issue.


# Requirements
- deno (a JavaScript interpreter)
