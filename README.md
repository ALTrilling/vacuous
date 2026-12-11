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
```
Vacuous: a concatenative homoiconic language for language development
Usage:
	deno main.ts [OPTIONS]    or    ./main.ts [OPTIONS]
Options:
	--show-stack		for debugging. Get visualization of the stack as it changes
	--show-ast			Before the code gets run, see how it is parsed
	--file				Import a file before running; Works the same as if one had typed the file into the REPL manually

```

It is recommended that you import the simply typed lambda calculus library: `lib/stlc.vac`.
It allows for type checking in addition to a number of helper functions.

# Example programs
```lisp
;;; Arithmatic ;;;
(+ 4 5) ; 9 

;;; Lists ;;;

(a b c) (d e f) +
; ( a b c d e f )

a b c () cons cons cons; (a b c)

;;; Homoiconocisim ;;;

; you can execute this quoted code using `@`
; the net effect is pushing `a`, `b`, `c` to the stack
(a b c) @
; a b c

;;; Map on array ;;;
( 1 2 3 4) (() cons @) map-pop-order@ (+ 1) map-pop-order
; (2 3 4 5)

;;; Fibbinacci ;;;

(dup 2 < () (dup 1 - fib@ swap n 2 - fib@ +) ?@ ):fib

10 fib@ ; 55

;;; Using the stlc type system ;;;

false 2 (+) eval @ ; Would output "Typechecking failing during application: Nat != Bool"

1 2 (+) eval@ ; ( >> 3 Nat )

```

# Requirements
- deno (a JavaScript interpreter)
