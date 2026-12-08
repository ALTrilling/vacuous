//usr/bin/env deno --watch-hmr --allow-all --no-check main.ts "$@" "$0"

import { match, P } from "npm:ts-pattern";
const dbg = console.log;

// We don't need the first call to `@` (which runs at the end of the outer scope and then recurses backward to find the flow).
// We don't need that b/c it is the bootstrap point. When the inside and outside world are bridged together.
// I'm considering doing that by explicitly having a `main` function, but that doesn't really feel in the concatenative spirit tbh
// Actually nvm that is so much easier to think about lol
// .....
// wait... even variable assignment isn't a primitive... fuck.
// Actually nvm, this (without a main function) should be fine b/c the Vau calculus forces you to always indicate where you are going next b/c of how applicative combiners work.

// christ do I need to explicitly evaluate all of these? That would actually sorta suck
// hmm... https://www.uiua.org/docs/combinators
// .... thinking.... based on the combinators there only semi-explicitly forming the evaluation graphs...
// And also how in vau calculus, the way that lambdas are setup causes the `eval` to keep shmooving along.

var show_stack: Boolean = Deno.args.includes("--show-stack");
var show_ast: Boolean = Deno.args.includes("--show-ast");

if (Deno.args[0] == "--help") {
    console.log("this is the help function");
    Deno.exit();
}

type Tok =
    | { typ: "ScopeOpen" }
    | { typ: "ScopeClse" }
    // HAHAHA I just realized that numbers don't need to be primitives either. They can also use free-variable-upward-penetration and the way they work can also be interpreted from above.
    // Wait.... SAME FUCKIN THING FOR STRINGS BWAHAHAHAAAAAAAAAAAAAAAAAAAAAA
    // ...
    // I'm realizing that technically `IntoVar` also could be? thaaaaaaaaat's very weird but I guess it should work?
    | { typ: "FromEnv"; val: string }
    // This means that we can serialize and keep comments :3
    | { typ: "Comment"; val: string };

function lexer(str: string): Array<Tok> {
    let chr: string;
    let cursor: number = 0;
    const toks: Array<Tok> = [];

    // Lot of the parsing logic I yoinked from `https://dev.to/hetarth02/i-made-my-own-json-parser-4902`
    while (cursor < str.length) {
        chr = str[cursor];
        if (chr === "@") {
            toks.push({ typ: "FromEnv", val: "@" });
            cursor++;
            continue;
        }
        if (chr === "(") {
            toks.push({ typ: "ScopeOpen" });
            cursor++;
            continue;
        }
        if (chr === ")") {
            toks.push({ typ: "ScopeClse" });
            cursor++;
            continue;
        }
        if (chr === ";") {
            chr = str[++cursor];
            let comment = "";
            // I think there is some carriage-return bullshit but I don't care.
            while (/[^\n]/.test(chr)) {
                comment += chr;
                chr = str[++cursor];
            }
            // I got rid of comments in the AST (but they could be added back very easily if we wanted).
            // toks.push({ typ: "Comment", val: comment });

            continue;
        }
        if (/\s/.test(chr)) {
            cursor++;
            continue;
        }
        if (chr === '"') {
            cursor++;

            chr = str[cursor];
            let val = "";
            while (chr != '"') {
                if (chr === undefined) {
                    throw new Error("Could not find end of string.");
                }
                val += chr;
                chr = str[++cursor];
            }
            cursor++;
            toks.push({ typ: "FromEnv", val });

            continue;
        }
        {
            // Realizing that it's actually quite difficult to make syntax errors in the language lol. Things will usually just get parsed as a variable name.
            let val = "";
            // Turns out the `regex.test(undefined)` returns `true` for some fucking reason
            while (
                chr !== undefined &&
                (val.length == 0 || chr != ":") &&
                /[^;()@\s]/.test(chr)
            ) {
                val += chr;
                chr = str[++cursor];
            }
            toks.push({ typ: "FromEnv", val });
        }
    }

    return toks;
}

class Nested {
    constructor() {
        this.list = [];
        this.ptrs = [this.list];
    }
    up() {
        let l = [];
        this.ptrs.at(-1).push(l);
        this.ptrs.push(l);
    }
    dn() {
        if (this.ptrs.length === 1) {
            throw new Error(
                "The only thing here is the ptr to the list itself. You can't get rid of that",
            );
        }
        this.ptrs.pop();
    }
    push(el) {
        this.ptrs.at(-1).push(el);
    }
}

type Ast = Array<String>;

// Although the lexer was similar to the JSON example,
// this is quite different b/c it is closer to being statement oriented.
function parser(toks: Array<Tok>): Ast {
    // dbg(toks)
    // I feel like I could do something fucked and have this not even fully parse correctly. Like allowing programs that are just `123 abc (`.
    // This sort of goes with the concatenative theme, but Iiii'm gonna not worry about that rn
    const ast = new Nested();

    for (const tok of toks) {
        match(tok)
            .with({ typ: "ScopeOpen" }, () => {
                ast.up();
            })
            .with({ typ: "ScopeClse" }, () => {
                ast.dn();
            })
            .with(P.select({ typ: P.union("FromEnv"), val: P.string }), (e) => {
                ast.push(e.val);
            })
            .exhaustive();
    }
    if (show_ast) {
        console.log(ast);
    }
    return ast.list;
}

function remove_comments(ast) {
    const exprs = [];
    for (const expr of ast) {
        // no, of course you can't use `typeof` for this. What are you? Stupid?
        if (Array.isArray(expr)) {
            exprs.push(expr);
            continue;
        }
        if (expr.typ) {
            exprs.push(expr.val);
        }
    }
    return exprs;
}

// Oh right the environment references form a fuuuuckinnnnnn graph.
// Mutual recursion baybeeee
// I don't *think* that there is ever a question of "what direction is upward" though so fvup shouldn't loop forever. I think.
// Yeah... I think even though `env` can form loops, the frames are just a tree. I think... For now (when continuations are used shit gets more complicated but I'm gonna not worry about that rn)

interface Frame {
    parent: Frame;
    // This may not even be necessary but I think it will make debugging a lot easier I think.
    // Though cleanup gets more complicated. Something something FinalizationRegistry and WeakRef. idk I'm not gonna worry about that rn. Especially since this is mostly just for debugging :p
    childs: Array<Frame>;
    // Handily this also works for things that simply implement the necessary methods
    stk: Array;
    env: Map;
}

// using the word "alloc" just to feel like a real programmer
function alloc_frame(parnet) {
    let frame = {
        parnet,
        childs: [],
        stk: [],
        env: new Map(),
    };
    parnet.childs.push(frame);
    return frame;
}

var to_consistent_string = (a) =>
    Array.isArray(a)
        ? "( " + a.map(to_consistent_string).join(" ") + " )"
        : a.toString();
// At the top level frame, we bridge to the outside world
const bridge = {
    get parent() {
        throw new Error(
            "The bridge does not have a parnet. Presumably you were digging through the flesh of frames and found no appropriate host. Ah vvell. I'm sure you'll find something to infest later.",
        );
    },
    childs: [],
    stk: [],
    env: new (class extends Map {
        get(nam) {
            // Psychic damage
            // > /^\d+$/.test("1")
            // true
            //
            // This also matches in spite of not being a fucking string (presumably it gets cast to a string)
            // > /^\d+$/.test(["1"])
            // true
            //
            // Also this returns `true`. Presumably for the same reason.
            // > /^\d+$/.test(1)
            // true
            if (typeof nam !== "string") return nam;
            if (/^\d+$/.test(nam)) {
                // Hmm... I'm pushing shit onto the stack here when I have digits.
                // And I'm not explicitly call "eval". I need to talk more with others and think about this
                return Number(nam);
            }
            // https://dev.to/xowap/the-string-matching-regex-explained-step-by-step-4lkp
            if (/"(([^\0-\x19"\\]|\\[^\0-\x19])*)"/.test(nam)) {
                return nam;
            }
            if (nam == "false") {
                return false;
            }

            if (nam == "true") {
                return true;
            }

            return super.get(nam) ?? nam;
        }
        // If any of the values are "undefined" then you fall over and die. So erm. Don't do that.
        has(nam) {
            return this.get(nam) !== undefined;
            // return super.get(nam)
        }
        // // This will probably change later due to linearity
        // set(key, val) {
        //   return super.set(key, val);
        // }
    })(
        Object.entries({
            // This looks like a Python tuple, but it is actually the `comma operator` and it just returns the last thing here.
            print: (a) => (console.log(to_consistent_string(a)), []),
            "+": (a, b) => (Array.isArray(a) ? [[...a, ...b]] : [a + b]),
            "*": (a, b) => [a * b],
            split: (a) => [a[0], structuredClone(a.slice(1))],
            cons: (a, bc) => [
                Array.isArray(bc)
                    ? (() => {
                          bc.unshift(a);
                          return bc;
                      })()
                    : [a, bc],
            ],
            "<": (a, b) => [a < b],
            ">": (a, b) => [a > b],
            "=": (a, b) => [
                Array.isArray(a)
                    ? Array.isArray(b)
                        ? a.length == b.length &&
                          b.every((ele, index: number) => ele === b[index])
                        : false
                    : a === b,
            ],
            and: (a, b) => [a && b],
            or: (a, b) => [a || b],
            not: (ab) => [!ab], // Jai: something feels wrong here
            "-": (a, b) => [a - b],
            "?": (p, t, f) => (p ? [t] : [f]),
            sqrt: (a) => [Math.sqrt(a)],
            swap: (a, b) => [a, b],
            drop: (a) => [],
            // Inside the world we cannot copy. We must ask the runtime to do this. And crucially, depending on the resource type, the runtime might say no.
            // Notably the language doesn't yet have
            // - any notion of types
            // - any way to specify (non)linearity
            dup: (a) => [a, a],
            slice: (l, b, a) => [structuredClone(l.slice(a, b))],
            length: (l) => [l.length],
            error: (a) => {
                throw new Error(a);
            },
            "list?": (l) => [Array.isArray(l)],
            "number?": (a) => [typeof a === "number"],
        }),
    ),
} satisfies Frame;

// ya know, I was thinking that `bridge` would be a special case with how it does shit like intercepting what an "integer" means. But then I realized that other frames can in fact also do that lol.
// Oh right. This allows us to do OOP lol. (yoinking from the `plan.typ`)
// ------------------
// Recently had the funny thought that the usage of the builder pattern is kind of like piping [with the namespace of the object wherein handlers are setup specifically] and then I realized that JS's `with` is literally exactly that lol

// ```
// obj
// .abc(1)
// .defg(2)
// .hij(3,4)
// .klm(5)
//
// pipe(obj
//   OBJ_abc(1),
//   OBJ_defg(2),
//   OBJ_hij(3,4),
//   OBJ_klm(5),
// )

// with (obj) {
// 	abc
// 	defg
// 	hij
// 	klm
// }
// ```
// it's like taking all of the properties of the object and putting them in the local environment. Another example is

// ```js
// let a, x, y;
// const r = 10;

// with (Math) {
//   a = PI * r * r;
//   x = r * cos(PI);
//   y = r * sin(PI / 2);
// }
// ```
// which looks cursed, but is equivalent to like
// ```js

// let a, x, y;
// const r = 10;
// {
//   let {cos, sin, ...} = Math
//   a = PI * r * r;
//   x = r * cos(PI);
//   y = r * sin(PI / 2);
// }
// ```
// ------------------

// TODO: both stack and env
// Free variable upward penetration. (fvup)
function fvup(exp, starting_frame) {
    let cursor = starting_frame;
    while (cursor !== null) {
        if (cursor.env.has(exp)) {
            return cursor.env.get(exp);
        } else {
            cursor = cursor.parnet;
        }
    }
}

// recursion would actually kinda suck here b/c we couldn't as easily look upward with that. So instead we explicitly handle the frames here I think
function interp(ast: Ast, nest = 1) {
    // console.log("interp")
    // One might assume that we recursively descend into the procedures and evalute them, but one would be incorrect to think that. For the same reason that defining a function with a body is quite a seperate thing from running it.
    // var ast = remove_comments(ast);
    // I'm hacking the main frame type-shit
    // It is in fact the "main" frame. Because it is the "frame" for "main"
    for (const exp of ast) {
        if (show_stack) {
            let indent_point = "│ ".repeat(nest - 1) + "├";
            let indent_start = "│ ".repeat(nest - 1) + "├─┬";

            if (exp == "@") {
                console.log(
                    indent_start +
                        "─── executing: " +
                        to_consistent_string(exp),
                );
            } else {
                console.log(
                    indent_point +
                        "─── executing: " +
                        to_consistent_string(exp),
                );
            }
        }

        // Even something like a number is an operation because it is a thing that changes the stack.
        if (typeof exp === "string" && exp == "@") {
            // Function application
            let fun: any = main_frame.stk.splice(0, 1)[0];
            if (Array.isArray(fun)) {
                // check if fun is an ast
                interp(fun, nest + 1);
            } else {
                throw new Error(
                    "Cannot evaluate" + fun.name + ". Not an array.",
                );
            } /* else if (typeof fun == "function") {
				let args = main_frame.stk.splice(0, fun.length);
				let output = fun(...args.reverse());
				main_frame.stk.unshift(...output);
			}*/
        } else if (exp == "!peek_env") {
            console.log(main_frame.env);
        } else if (exp[0] == ":") {
            // Assignment
            main_frame.env.set(exp.slice(1), main_frame.stk.shift());
        } else {
            let op = fvup(exp, main_frame);
            if (typeof op == "function") {
                if (main_frame.stk.length < op.length) {
                    throw new Error(
                        "The function " +
                            op.name +
                            " attempted to take from an empty stack",
                    );
                }
                let args = structuredClone(main_frame.stk.splice(0, op.length));
                let output = op(...args.reverse());
                main_frame.stk.unshift(...output);
            } else {
                main_frame.stk.unshift(op);
            }
        }

        if (show_stack) {
            let indent = "│ ".repeat(nest);
            for (const s of main_frame.stk) {
                console.log(indent + to_consistent_string(s));
            }
            // console.log(indent + "------------")
        }
    }
}

const pipe = (x, ...fns) => fns.reduce((v, f) => f(v), x);

function balancedParens(str: string): "balanced" | "incomplete" | "error" {
    let parenCount = 0;
    for (const char of str) {
        if (char == "(") {
            parenCount += 1;
        } else if (char == ")") {
            parenCount -= 1;
        }
        if (parenCount < 0) {
            return "error";
        }
    }
    return parenCount == 0 ? "balanced" : "incomplete";
}
if (!Deno.args.includes("--uninteractive")) {
    var main_frame = alloc_frame(bridge);

    if (Deno.args.includes("--file") || Deno.args.includes("-f")) {
        const flag_index = Deno.args.findIndex(
            (val: string) => val == "--file" || val == "-f",
        );
        const path = Deno.args.at(flag_index + 1);
        if (path == undefined) {
            throw new Error("Must provide file path");
        }
        const target_source = Deno.readTextFileSync(path);
        pipe(target_source, lexer, parser, interp);
    }

    while (true) {
        try {
            main_frame.stk = [];

            let parens: "balanced" | "incomplete" | "error";
            let input = (prompt(">>>") ?? Deno.exit()) + "\n";

            while ("incomplete" == (parens = balancedParens(input))) {
                input += (prompt("...") ?? Deno.exit()) + "\n";
            }

            if (parens == "error") {
                throw new Error("Unexpected ')'");
            }

            pipe(input, lexer, parser, interp);

            if (main_frame.stk.length != 0) {
                console.log(
                    main_frame.stk
                        .reverse()
                        .map(to_consistent_string)
                        .join(" "),
                );
            }
        } catch (err: any) {
            console.log(err.message);
        }
    }
} else {
    var main_frame = alloc_frame(bridge);
    let input = "1 2 + print";

    const ast = pipe(input, lexer, parser);
    // dbg(ast)
    interp(ast);
}
