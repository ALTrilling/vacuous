<h1 align="center">
	Vacuous
</h1>
<div align="center">
	An experiment in simplicity
</div>

Vacquaes (pronounced "vacuous") is language that originally attempted to unify 4 distinct subject areas: 
- Vau Calculus
- concatenative style programming
- quantitive type theory
- algebraic effects

But has, at this point, generalized beyond
- vau calculus ([applicative vs operative] is just a matter of which localities you pick)
- QTT having a multiplicity of zero in signatures is clever, but it is overly reductive. We try to be more general
- Algebraic effects are generalized to "non-localities"

As for concatenative programming, I don't think that we really generalized further with it, so much as... going further into the "all tokens are instructions which makes that you can cut and paste them"

The project report (though iirc this is mostly just the delta from the prior report, and therefore may be lacking in information) can be found [here](Project_Report.pdf)

Written in Rust to be ⚡blazingly fast⚡  (Author's note: Not actually Rust or blazingly fast)"

# Usage

You can see the language at [a demo here](https://users.wpi.edu/~spande/vacuous.html), or run it from this repo with
```bash
./main.ts
Usage: vacuous --help
       vacuous [--show-stack] [--show-ast] -f/--file FILE -l/--lexer-file FILE
```

Since we have no built-in parser (as it can be implemented within the bridge), we also decided to jettison a hard-coded lexer. Currently however, there is only one lexer and all the code uses that.
Run like
```bash
# I think most of the examples should be up to date with the language? Though I don't think stlc is.
./main.ts -l lexers/std-lex-rules.jsonc -f examples/SOME_EXAMPLE_67
```
The demo website shows `examples/untyped/fact`. An example with factorial.

# Requirements
- deno (a JavaScript interpreter)


Keep in mind that pieces of this are very much a work in progress, and should be taken with a grain of "this isn't done. This is what our general goal is, but this is not the final shape that the language will take":

# Main Features:

## Non-localities

 - {Algebraic effects, Object oriented programming (read the paper "Handling Bidirectional Control Flow". It is very good and quite dense. It also shows how lifetimes can be generalized from handlers)}

 - "Adaptors" come easily. Both from lower to higher frames, and eventually in the bridge to the outside world
 
 - Quoting is an emergent property via "syntactic constructors". This was very weird to realize.
 
 - A "parser" is not needed b/c the tokens are instructions for the frame

 - There is no "language core" at all. Everything comes from above (usually the bridge). This also works rather handily for resouce-cognizance b/c if you have something like a file descriptor, you don't have the ability to make another one of those. You have to ask the runtime (bridge). And the runtime might tell you that {it cannot, you are not allowed to do that}. This kind of makes sense in a way.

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

Ann and Coa also pair well with Hoare logic. Analgous somewhat to {pre, post} condition. However, because {Ann, Coa} is just a feature within the language, we can perform arbitrary computation with it. Meaning that the {types, conditions} can become arbitrarily complex. Here is an image with [some explanations] and [demonstrations of the analogs] ![types and hoare logic analogs](types-and-hoare-logic-analogs.png)

This should also play well with the resource logic, allowing for arbitrary complexity at typechecking time for resource usage aswell.

Interestingly, a limitation of dependent types is that (iirc) they play badly with mutability (which is why they don't show up in imperative langs). This is because if you are doing proofs, it's actually considered non-ideal if `2 + 2 = 4` can become `2 + 2 = 5`. And, according to our calculations, `4` is actually a different number than `5` is. 

But because resource access is done explicitly (or at least it should be. The current implementation of this may have escape hatches that are meant to be removed), this is somewhat less of an issue.

Also, Jai (might've) gotten universe stratification to work? I'm blanking on the status of that. 

Btw, as a lot of the type system implementation is quite experimental, it is very much possible that pieces of the type system are incorrect. Or, one could say, the type annotations are "vacuous" (I'm too eepy to think about if that is a proper technical usage of the term. But in common parlance, I think it works.)

Also, Jai came up with the hilarious comment of (in a salesman's voice) "You can prove everything that is true. And more!" and that made both of us crack up hard enough that I feel I must include it