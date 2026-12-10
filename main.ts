//usr/bin/env deno --watch-hmr --allow-all --no-check main.ts "$@" "$0"
const dbg = console.log;
const pipe = (x, ...fns) => fns.reduce((v, f) => f(v), x);
const uuid = () => crypto.randomUUID().slice(0, 8);

if (Deno.args.includes("--help") || Deno.args.includes("-h")) {
    console.log(
        "Vacuous: a concatenative homoiconic language for language development\n" +
            "Usage:\n" +
            "	deno main.ts [OPTIONS]    or    ./main.ts [OPTIONS]\n" +
            "Options:\n" +
            "	--show-stack		for debugging. Get visualization of the stack as it changes\n" +
            "	--show-ast			Before the code gets run, see how it is parsed\n" +
            "	--file				Import a file before running; Works the same as if one had typed the file into the REPL manually",
    );
    Deno.exit(0);
}

if (Deno.args.includes("--help") || Deno.args.includes("-h")) {
  console.log(
"Vacuous: a concatenative homoiconic language for language development\n" +
"Usage:\n" +
"	deno main.ts [OPTIONS]    or    ./main.ts [OPTIONS]\n" +
"Options:\n" +
"	--show-stack		for debugging. Get visualization of the stack as it changes\n" +
"	--show-ast			Before the code gets run, see how it is parsed\n" +
"	--file				Import a file before running; Works the same as if one had typed the file into the REPL manually"

);
  Deno.exit(0);
}

// I yoinked this from a prior project and I think I yoinked that from some other code blob I saw (which I didn't write and don't have the source), but upon looking closer I'm unsure if humans were involved in its creation....
function type(x) {
    // annotated things report their annotation
    if (x?.kind === "Ann" && x.typ.kind === "Base") return x.typ.name;
    if (x === null) return "null";
    const t = typeof x;
    if (t !== "object" && t !== "function") return t;
    const tag = Object.prototype.toString.call(x).slice(8, -1);
    if (tag !== "Object") return tag;
    const proto = Object.getPrototypeOf(x);
    if (proto === null) return "Object";
    return proto.constructor?.name || "Object";
}

// https://quickref.me/repeat-an-array.html
const repeat = (arr, n) => [].concat(...Array(n).fill(arr));

// Doing this in JS because doing it in the language would be difficult.....
// Also, some might claim that the way that I did this is "completely incongruous to the existing language"
// But ummmmmmm I don't care about that rn.
class TypeErr extends Error {}
const Ann = (val, typ) => ({ kind: "Ann", val, typ });
const Bri = (body) => ({ kind: "Bri", body });
// I could just call this "term", but "base" feels a bit clearer and I can change it later if desirable.
const Base = (name, pred) => ({ kind: "Base", name, pred });
// I do feel like calling this "variables" is a bit confusing (since there are already a lot of variables happening)
// So "symbolics" feels a bit cleaer imo. 
let syms = 0;
const fresh = () => ({ kind: "Sym", id: `x${syms++}` });
const raw = (x) => (x?.kind === "Ann" ? x.val : x);
const is_sym = (x) => raw(x)?.kind === "Sym";
// Using this for the time being b/c `Nested` helps with footguns, and this helps with footguns against setting that up.
// Though the name shld probably changed away from "Nested" because it now longer actually um... does that.
const nest = (items) => {
    const n = new Nested();
    items.forEach((i) => n.push(i));
    return n;
};
// Apparently structuredClone has some limitations. This should help
const clone = (x) =>
    x instanceof Nested
        ? nest(x.list.map(clone))
        : x?.kind === "Ann"
          ? Ann(clone(x.val), x.typ)
          : x;

// Some might claim that it is a "bad idea" to write branches like this. It's fine probably.
// Formatter makes if tucked though lol
const show = (x) =>
    x instanceof Nested
        ? `(${x.list.map(show).join(" ")})`
        : x?.kind === "Ann"
          ? `{${show(x.val)} : ${show(x.typ)}}`
          : x?.kind === "Sym"
            ? x.id
            : x?.kind === "Base"
              ? x.name
              : x?.kind === "Bri"
                ? `I¸${show(x.body)}`
                : String(x);

const NUM = Base("number", (x) => typeof x === "number");
const BOOL = Base("boolean", (x) => typeof x === "boolean");
const ANY = Base("any", () => true);
// Unniverse stratification is for nerds.
const TYPE = Base("type", (x) => x?.kind == "Base");
// Arithmetic on a symbolic value results in a new symbol of the result type.
const num2 = (a, b, fn, res) =>
    is_sym(a) || is_sym(b) ? Ann(fresh(), res) : fn(raw(a), raw(b));

// If we use `cond`, we can't check that statically. I think if we tried to do that it would take an exponentially high amount of time.
// So we just check at runtime. I wish we could check statically but thats going to be a future thing.
let checking = false;
// Checks the type of the `body` to make sure it is of type `T` in frame `parent` and gives it the name `name`
function check(body, T, name, parent) {
    const fr = alloc_frame(parent);
    // recursion: inside its own body, `name` is an opaque value of type T
    fr.env.set(name, (g) => g.stk.push(Ann(fresh(), T)));
    checking = true;
    try {
        // a function type gets one symbolic input
        // So at that point it is literally just `body T ann @`
        if (T.kind === "Bri") fr.stk.push(fresh());
        run(
            T.kind === "Bri" ? [body, T, "ann", "@"] : [body, T, "ann"],
            fr,
            10000,
        );
        return `yay! ${name} typechecks`;
    } catch (e) {
        return e instanceof TypeErr
            ? `failed :(. ${name}: ${e.message}`
            : `${name}: couldn't be checked statically because it seems like we hit something that doesn't work on symbols. So it's only checked at runtime. (${e.message})`;
    } finally {
        checking = false;
    }
}

// This is a function to make regex checking easier. Used a lot in the lexer
function rmatch(regex, str) {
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

    // Also turns out the `regex.test(undefined)` returns `true` in some cases. Grand stuff.
    //

    let type_str = type(str);
    if (type_str !== "string")
        throw new Error(`
        the string is not a string.
        type(str): ${type_str}
        regex: ${regex}
        JSON.stringify(str): ${JSON.stringify(str)}
    `);
    return regex.test(str);
}

// This function lexes the string into individual tokens
function lexer(str: string): Array<Tok> {
    let chr: string;
    let cursor: number = 0;
    const toks = [];

    // Lot of the parsing logic I yoinked from `https://dev.to/hetarth02/i-made-my-own-json-parser-4902`
    while (cursor < str.length) {
        chr = str[cursor];
        // Certain special characters
        // if (/[@()]/.test(chr)) {
        if (rmatch(/[@()]/, chr)) {
            toks.push(chr);
            cursor++;
            continue;
        }
        // if (chr === ";") {
        if (rmatch(/;.*/, chr)) {
            chr = str[++cursor];
            let comment = ";";
            // I think there is some carriage-return bullshit but I don't care.
            while (/[^\n]/.test(chr)) {
                comment += chr;
                chr = str[++cursor];
            }
            toks.push(comment);
            continue;
        }
        // if (/\s/.test(chr)) {
        if (rmatch(/\s/, chr)) {
            cursor++;
            continue;
        }
        // if (chr === '"') {
        if (rmatch(/"/, chr)) {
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
            toks.push(val);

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
            toks.push(val);
        }
    }
    // dbg(toks)
    return toks;
}

// The `.up` and `.dn` might be pointless tbh. But I changed `pop` so it actually fucking tells me when there is an issue because otherwise JS wouldn't.
class Nested {
    #ptrs;
    constructor() {
        this.list = [];
        this.#ptrs = [this.list];
    }
    up() {
        // let l = [];
        // this.#ptrs.at(-1).push(l);
        // this.#ptrs.push(l);
    }
    dn() {
        // if (this.#ptrs.length === 1) {
        //     throw new Error(
        //         "The only thing here is the ptr to the list itself. You can't get rid of that",
        //     );
        // }
        // this.#ptrs.pop();
    }
    push(el) {
        this.#ptrs.at(-1).push(el);
    }
    pop(el) {
        let out = this.#ptrs.at(-1).pop(el);
        if (out === undefined) {
            throw new Error(
                "It's not like JS would tell if you if you popped from a list and it didn't have any elements, so I will be the one to do so",
            );
        }
        return out;
    }
}

// Hilariously, we don't even need a parser. `(` and `)` are themselves functions which cause us to go up and downward.

// The frame holds the current state of the program
interface Frame {
    parnet: Frame;
    // This may not even be necessary but I think it will make debugging a lot easier I think.
    // Though cleanup gets more complicated. Something something FinalizationRegistry and WeakRef. idk I'm not gonna worry about that rn. Especially since this is mostly just for debugging :p
    // childs: Array<Frame>;
    // Handily this also works for things that simply implement the necessary methods
    stk: Array;
    env: Map;
    new_instrs: Array;
}

// using the word "alloc" just to feel like a real programmer
// This creates a new frame from an existing frame
function alloc_frame(parnet) {
    let frame = {
        parnet,
        // childs: [],
        stk: new Nested(),
        // stk: [],
        env: new Map(),
        new_instrs: [],
    };
    // frame.next_frame = frame;
    // parnet.childs.push(frame);
    return frame;
}

// This constructs a syntactic frame from an existing frame. Syntactic frames are used to quote anything run in it. This is used for parenthesized code in the programs
function syntactic_frame(parnet) {
    // We can derive {quoting, homo-iconicism} from non-locality. When we dig upward, we only find syntactic constructors (This means that the only difference between applicative and operative is the nonlocalities!!)
    //
    // (yoinking from the Python code I previously wrote)
    //
    // ```python
    // import dataclasses as dc; import ast; import operator as op
    // @dc.dataclass
    // class Boop:
    // 	o: any
    // 	l: any
    // 	r: any
    // evil = lambda o, a, b: {
    // 	ast.Add: op.add,
    // 	ast.Sub: op.sub
    // }[type(o)](a, b)
    // def interp(s, constructor):
    // 	e = ast.parse(s).body[0].value
    // 	l = e.left.value; r = e.right.value; o = e.op
    // 	return constructor(o, l, r)
    // print(interp(s = "1 + 1", constructor=Boop))
    // print(interp(s = "1 + 1", constructor=evil))
    //
    let frame = {
        parnet,
        // childs: [],
        stk: new Nested(),
        // stk: [],
        env: new (class extends Map {
            get(nam) {
                if (nam === "(") {
                    // Deeper
                    return (f) => {
                        // f.stk.up()
                        f.next_frame = syntactic_frame(f);
                    };
                }
                if (nam === ")") {
                    return (f) => {
                        // Reset the frame back to the parent
                        // dbg(parnet)
                        f.next_frame = parnet;
                        parnet.stk.push(f.stk);
                    };
                }
                return (f) => {
                    // dbg("default. just a token:", nam)
                    // f.stk.push(`tok_${nam}`);
                    f.stk.push(nam);
                };
            }
        })(),
        new_instrs: [],
    };
    // frame.next_frame = frame;
    // parnet.childs.push(frame);
    return frame;
}

// The idea of a cell is that a cell can be duplicated and any modifications to it will modify any other copies
function Cell() {
    return {
        // Holds the value and because this is a reference, if it is changed one place, it will be changed in another
        v: undefined,
        // potentially makes debugging easier? Since I can look at and correlate shit.
        uuid: uuid(),
    };
}

// Helper funcion to complain about using not a number when something expects a number
function binop_nan_error(a, b) {
    if (type(a) !== "number" || type(b) !== "number") {
        throw new Error(`not a number :p
            type(a): ${type(a)}
            type(b): ${type(b)}
            a: ${a}
            b: ${b}
        `);
    }
}

// At the top level frame, we bridge to the outside world
// The functions defined here are basically the initial environment
const bridge = {
    // childs: [],
    // stk: [],
    stk: new Nested(),
    env: new (class extends Map {
        get(nam) {
            // If this is an array or something it just goes on the stack. I feel like I will regret this shortly.
            if (type(nam) !== "string") {
                // console.warn("this is pushing something that isn't a string. Did you actually intend this?")
                // return (f) => f.stk.push(nam)
                return (f) => f.stk.push(clone(nam));
            }
            // dbg("get nam", nam)
            // These are not nouns. They are verbs. They take in the environment and stack and change them in some way.
            if (rmatch(/^\d+$/, nam)) {
                return (f) => f.stk.push(Number(nam));
            }
            // https://dev.to/xowap/the-string-matching-regex-explained-step-by-step-4lkp
            if (rmatch(/"(([^\0-\x19"\\]|\\[^\0-\x19])*)"/, nam)) {
                // return nam;
                return (f) => f.stk.push(nam);
            }
            if (rmatch(/^false$/, nam)) {
                // return false;
                return (f) => f.stk.push(false);
            }

            if (rmatch(/^true$/, nam)) {
                // return true;
                return (f) => f.stk.push(true);
            }

            // Literally just a comment
            if (rmatch(/;.*/, nam)) {
                return (f) => {};
            }

            if (rmatch(/:.*/, nam)) {
                // return (f) => {
                //     f.env.set(nam.slice(1), f.stk.pop())
                // }
                return (f) => {
                    let beep = uuid();
                    let val = f.stk.pop();
                    let var_nam = nam.slice(1);
                    f.env.set(var_nam, (g) => {
                        // dbg(var_nam, val, beep)
                        // lmaoooo if I didn't clone this, it uses the same instructions multiple times. So I basically accidentally made linear control flow lol
                        // g.stk.push(structuredClone(val))
                        g.stk.push(clone(val));
                        // If we wanted to enforce linearity here, we would just do
                        // f.env.delete(var_nam)
                        // if (val?.typ?.linear) f.env.delete(var_nam)
                        if (val?.typ?.linear)
                            f.env.set(var_nam, () => {
                                // I could've just deleted the handler (which would be reasonable. It shouldn't exist anymore),
                                // but that is more confusing. So I'm replacing it with this message: the handler was already used.`,

                                throw new TypeErr(
                                    `${var_nam} is linear but you tried to duplicate it.`);
                            });
                    });
                };
            }

            // Sorry El. Much as I do like doing this in Python, I really don't like variables becoming string literals.
            // return super.get(nam) ?? nam;
            return super.get(nam);
        }
    })(
        Object.entries({
            // "@": (f) => {
            //     // dbg(f.stk.list)
            //     let proc = f.stk.pop()
            //     // dbg(proc)
            //     if (type(proc.list) !== "Array") throw new Error ("You presumably tried to evaluate something that isn't a procedure")
            //     // f.new_instrs = proc.list;
            //     f.new_instrs = proc.list;
            // },
            //

            // TBD on if I fucked other pieces of the program up in the process of adding the bri/ann stuff. Hopefully I didn't?
            "@": (f) => {
                // dbg(f.stk.list)
                let proc = f.stk.pop();
                // {f : T} @  ->  call T on f (builds the wrapper), then run the wrapper
                if (proc?.kind === "Ann") {
                    f.stk.push(proc.val);
                    f.new_instrs = [...proc.typ.body.list, "@"];
                    return;
                }
                // an opaque function (only during checks): eats one thing, gives back something unknown.
                // According to Jai this "could maybe be reused for type holes in the future" but I am far to eepy to validate this.
                // They might be right tho?
                if (proc?.kind === "Sym") {
                    f.stk.pop();
                    f.stk.push(fresh());
                    return;
                }
                // dbg(proc)
                if (type(proc.list) !== "Array")
                    throw new Error(
                        "You presumably tried to evaluate something that isn't a procedure",
                    );
                // f.new_instrs = proc.list;
                f.new_instrs = proc.list;
            },
            // "cond": (f) => {
            //     let a = f.stk.pop()
            //     let b = f.stk.pop()
            //     let c = f.stk.pop()
            //     f.stk.push(a ? b : c)
            // },
            cond: (f) => {
                // Jai said:
                // I'm sure there is a way to do this at comptime. Maybe pushing a witness of the condition and not condition and typechecking each individually?
                // Similar to Hoare Logic.
                // Ah well. Thats a future problem
                //
                // I believe I agree with this. I looked a bit into dependent type systems pairing well with conditions (like, if you are in a condition that is a proof that the condition passed),
                // but I need to research a bit more at that. Seems super interesting though. Seems like it could make writing dependent types a lot easier.
                let a = f.stk.pop();
                let b = f.stk.pop();
                let c = f.stk.pop();
                if (is_sym(a)) throw new Error("cond on a symbolic boolean");
                f.stk.push(a ? b : c);
            },
            log: (f) => {
                // console.log(f.stk.pop())
                let x = f.stk.pop();
                if (!checking) console.log(show(x));
            },
            "?": (f) => {
                // dbg({
                //     stk: f.stk.list,
                //     env: f.env
                // })
                dbg(f.stk.list);
            },
            "+": (f) => {
                // Strong contender for dumbest thing I've ever written.
                let a = f.stk.pop();
                let b = f.stk.pop();
                // Evil and fucked up polymorphism.
                // Technically this is multiple dispatch.
                let polymorphic = fvup(`${type(a)}.${type(b)}.+`, f);
                f.stk.push(a);
                f.stk.push(b);
                polymorphic(f);
            },
            "number.number.+": (f) => {
                let a = f.stk.pop();
                let b = f.stk.pop();
                // f.stk.push(a + b)
                f.stk.push(num2(a, b, (a, b) => a + b, NUM));
            },
            // Very much dealing with the symptom rather than the cause here. But nonetheless.
            "number.string.+": (f) => {
                let a = f.stk.pop();
                let b = f.stk.pop();
                f.stk.push(Number(a) + b);
            },
            "*": (f) => {
                let a = f.stk.pop();
                let b = f.stk.pop();
                binop_nan_error(a, b);
                // f.stk.push(b * a)
                f.stk.push(num2(a, b, (a, b) => b * a, NUM));
            },
            "-": (f) => {
                let a = f.stk.pop();
                let b = f.stk.pop();
                binop_nan_error(a, b);
                // f.stk.push(b - a)
                f.stk.push(num2(a, b, (a, b) => b - a, NUM));
            },
            "<": (f) => {
                let a = f.stk.pop();
                let b = f.stk.pop();
                binop_nan_error(a, b);
                // f.stk.push(b < a)
                f.stk.push(num2(a, b, (a, b) => b < a, BOOL));
            },
            ">": (f) => {
                let a = f.stk.pop();
                let b = f.stk.pop();
                binop_nan_error(a, b);
                // f.stk.push(b > a)
                f.stk.push(num2(a, b, (a, b) => b > a, BOOL));
            },

            // "copy": (f) => {
            //     let x = f.stk.pop()
            //     f.stk.push(x)
            //     f.stk.push(x)
            // },
            // "drop": (f) => {
            //     f.stk.pop()
            // },
            // 
            // I'll go with a cleaner and more polymorphic approach in future, but for rn, I'm just having linearity as a specific example case.
            // I do think the idea of being able to control resources through polymorphism at the type level would go hard as fuck though.
            // But for right now I'm not gonna do that.
            copy: (f) => {
                let x = f.stk.pop();
                if (x?.typ?.linear)
                    throw new TypeErr(
                        `can't copy ${show(x)} since it is linear`,
                    );
                f.stk.push(x);
                f.stk.push(clone(x));
            },
            drop: (f) => {
                let x = f.stk.pop();
                if (x?.typ?.linear)
                    // Jai: "Adrian, shouldn't dropping on a linear reference be allowed, just not duplicating?"
                    // Me: Nope. that would be affine logic.
                    throw new TypeErr(
                        `can't drop ${show(x)} since it is linear`,
                    );
            },
            // Make a new type that is forced to be linear.
            // Again, this isn't particularly well integrated into the system. I'm not gonna worry about that rn.
            linear: (f) => {
                let T = f.stk.pop();
                f.stk.push({ ...T, name: `${T.name}!`, linear: true });
            },
            // Strip the annotation.
            use: (f) => {
                f.stk.push(raw(f.stk.pop()));
            },
            // I feel like I'm going to regret the usage of the combination of JS types with this system. But maybe not?
            number: (f) => f.stk.push(NUM),
            boolean: (f) => f.stk.push(BOOL),
            any: (f) => f.stk.push(ANY),
            type: (f) => f.stk.push(TYPE),
            // v T ann
            ann: (f) => {
                let T = f.stk.pop();
                let v = f.stk.pop();
                // I¸ >< ann. push the value, run the bridge
                if (T?.kind === "Bri") {
                    f.stk.push(v);
                    f.new_instrs = [...T.body.list];
                    return;
                }
                if (T?.kind !== "Base")
                    throw new TypeErr(`${show(T)} isn't a type`);
                // ann >< ann. they have to agree.
                // God I fuckin love how small the core of this is.
                if (v?.kind === "Ann") {
                    if (v.typ !== T)
                        throw new TypeErr(
                            `expected ${show(T)}, got ${show(v)}`,
                        );
                    return f.stk.push(v);
                }
                // Symbol without an annotation
                if (v?.kind === "Sym") return f.stk.push(Ann(v, T));
                if (!T.pred(v))
                    throw new TypeErr(`expected ${show(T)}, got ${show(v)}`);
                f.stk.push(T.linear ? Ann(v, T) : v);
            },
            // `A B ->` is a bridge that turns f into (A ann f @ B ann)
            "->": (f) => {
                let B = f.stk.pop();
                let A = f.stk.pop();
                f.stk.push(
                    Bri(
                        nest([
                            nest([A, "ann"]),
                            "swap",
                            "cons",
                            nest(["@", B, "ann"]),
                            "concat",
                        ]),
                    ),
                );
            },
            // `A (family) Pi` is a bridge that turns f into (A ann copy f @ swap family @ ann)
            // so the result's type is computed from the input
            Pi: (f) => {
                let F = f.stk.pop();
                let A = f.stk.pop();
                f.stk.push(
                    Bri(
                        nest([
                            nest([A, "ann", "copy"]),
                            "swap",
                            "cons",
                            nest(["@", "swap", F, "@", "ann"]),
                            "concat",
                        ]),
                    ),
                );
            },
            concat: (f) => {
                let a = f.stk.pop();
                let b = f.stk.pop();
                f.stk.push(nest([...b.list, ...a.list]));
            },
            // (body) T (name) def   checks body against T, then binds name to {body : T}
            def: (f) => {
                let name = f.stk.pop().list[0];
                let T = f.stk.pop();
                let body = f.stk.pop();
                dbg(check(body, T, name, f));
                f.env.set(name, (g) => g.stk.push(Ann(clone(body), T)));
            },

            // Because variables are a thing, this has less of a point.
            swap: (f) => {
                let a = f.stk.pop();
                let b = f.stk.pop();
                f.stk.push(a);
                f.stk.push(b);
            },
            "(": (f) => {
                // f.stk.up()
                // We pass in `f` here so it knows its way back
                f.next_frame = syntactic_frame(f);
            },
            // Hilariously, we don't need to balance parens b/c the bridge never sees the end-paren. Only the syntacic frame does. If the bridge does see this, then that means that the parens aren't balanced
            // Gawd I love emergent behavior.
            // ")": (f) => {
            //     f.stk.dn()
            // },
            cell: (f) => {
                f.stk.push(Cell());
            },
            "cell.put": (f) => {
                let a = f.stk.pop();
                let b = f.stk.pop();
                b.v = a;
                f.stk.push(b);
            },
            cons: (f) => {
                let a = f.stk.pop();
                let b = f.stk.pop();
                b.push(a);
                f.stk.push(b);
            },
            uncons: (f) => {
                // let it = f.stk.pop()
                // let [x, ...xs] = it.list

                // let n = new Nested()
                // // perishes and dies
                // xs.forEach(x => n.push(x))
                // // dbg("it", it)
                // // dbg("x", x)
                // // dbg("xs", xs)
                // f.stk.push(n)
                // f.stk.push(x)
                let it = f.stk.pop();
                if (is_sym(it)) throw new Error("uncons on a symbolic value");
                let [x, ...xs] = it.list;

                let n = new Nested();
                // perishes and dies
                xs.forEach((x) => n.push(x));
                // dbg("it", it)
                // dbg("x", x)
                // dbg("xs", xs)
                f.stk.push(n);
                // read numbers as numbers (I think this is why `number.string.+` is being called?)
                f.stk.push(/^\d+$/.test(x) ? Number(x) : x);
            },
            length: (f) => {
                f.stk.push(f.stk.pop().list.length);
            },
        }),
    ),
    new_instrs: [],
} satisfies Frame;
// bridge.next_frame = bridge;

// TODO: work properly with both the stack and env. This mostly just works with the `.env` atp I think
// Free variable upward penetration. (fvup)
// This takes an expression `exp` and searches for its definition starting at the starting frame and going up
function fvup(exp, starting_frame) {
    let cursor = starting_frame;
    while (true) {
        if (cursor === undefined)
            throw new Error(
                `somehow cursor is undefined. This indicates that something else wrong happend. By the way, the {starting_frame === undefined} is ${starting_frame === undefined}`,
            );
        if (cursor.env === undefined)
            throw new Error(
                "So, cursor isn't undefined, but `cursor.env` is. You probably fucked up its construction?",
            );
        let v = cursor.env.get(exp);
        if (v) {
            return v;
        } else {
            cursor = cursor.parnet;
            if (cursor === undefined) {
                throw new Error(`
The bridge does not have a parnet. Presumably you were digging through the flesh of frames and found no appropriate host. Ah vvell. I'm sure you'll find something to infest later.
Seems like you were looking for ${exp}
                    `);
            }
        }
    }
}

// function interp(toks) {
//     // recursion would actually kinda suck here b/c we couldn't as easily look upward with that. So instead we explicitly handle the frames here I think

//     // One might assume that we recursively descend into the procedures and evalute them, but one would be incorrect to think that. For the same reason that defining a function with a body is quite a seperate thing from running it.

//     // I'm hacking the main frame type-shit
//     // It is in fact the "main" frame. Because it is the "frame" for "main"
//     // nvm calling it "curr_frame" is clearer
//     let curr_frame = alloc_frame(bridge);
//     let prog = [...toks];
//     // This is also nice because it means that when something breaks, I don't leave the hot-reloading loop.
//     let fuel = 1000;

//     // for (const instr of prog) {
//     try {
//         while (prog.length) {
//             fuel--;
//             if (!fuel) {
//                 throw new Error("ran out of fuel lol")
//             };
//             // dbg(prog)
//             let instr = prog.shift();
//             // dbg("instr", instr)
//             // dbg(instr)
//             let op = fvup(instr, curr_frame)
//             if (type(op) !== "Function") {
//                 dbg("what `fvup` found wasn't a function. It was: ", op)
//             }
//             op(curr_frame)
//             // take on any new instructions that the prior instruction gave us.
//             // prog = prog.concat(lexer(curr_frame.new_instrs))
//             // curr_frame.new_instrs = "";
//             // prog = prog.concat(curr_frame.new_instrs)
//             // dbg("curr_frame.new_instrs", curr_frame.new_instrs)
//             // dbg("new_instrs", curr_frame.new_instrs)
//             //
//             // Fucky transfer of the instructions from the current frame.
//             prog = [...curr_frame.new_instrs, ...prog]
//             curr_frame.new_instrs.length = 0;
//             // And perhaps go somewhere new. The program structure cannot be assumed to be a stack. Though of course that is most common. BUt if we wanted to, this would allow us to fairly easily setup stack swiching or some bullshit.
//             // curr_frame = curr_frame.next_frame ?? curr_frame

//             if (curr_frame.next_frame) {
//                 curr_frame = curr_frame.next_frame
//                 curr_frame.next_frame = undefined;
//             }
//             // dbg(curr_frame.stk.list)
//         }
//     } catch (error) {
//         console.error(error)
//     }
//     dbg("fuel remaining (if it is 0, that is probably bad.):", fuel)
//     fvup("?", curr_frame)(curr_frame)
// }
//

// This interprets an expression in a frame built from the bridge (default environment)
function interp(toks) {
    let prog = [...toks];
    let fuel = 1000;
    // recursion would actually kinda suck here b/c we couldn't as easily look upward with that. So instead we explicitly handle the frames here I think

    // One might assume that we recursively descend into the procedures and evalute them, but one would be incorrect to think that. For the same reason that defining a function with a body is quite a seperate thing from running it.

    // I'm hacking the main frame type-shit
    // It is in fact the "main" frame. Because it is the "frame" for "main"
    // nvm calling it "curr_frame" is clearer
    let curr_frame = alloc_frame(bridge);
    // This is also nice because it means that when something breaks, I don't leave the hot-reloading loop.
    try {
        while (prog.length) {
            fuel--;
            if (!fuel) {
                throw new Error("ran out of fuel lol")
            };
            // dbg(prog)
            let instr = prog.shift();
            // dbg("instr", instr)
            // dbg(instr)
            let op = fvup(instr, curr_frame)
            if (type(op) !== "Function") {
                dbg("what `fvup` found wasn't a function. It was: ", op)
            }
            op(curr_frame)
            // take on any new instructions that the prior instruction gave us.
            // prog = prog.concat(lexer(curr_frame.new_instrs))
            // curr_frame.new_instrs = "";
            // prog = prog.concat(curr_frame.new_instrs)
            // dbg("curr_frame.new_instrs", curr_frame.new_instrs)
            // dbg("new_instrs", curr_frame.new_instrs)
            //
            // Fucky transfer of the instructions from the current frame.
            prog = [...curr_frame.new_instrs, ...prog]
            // (a fresh array, not `.length = 0`: new_instrs may be a type's own body
            curr_frame.new_instrs = [];

            // And perhaps go somewhere new. The program structure cannot be assumed to be a stack. 
			// Though of course that is most common. BUt if we wanted to, this would allow us to fairly easily setup stack swiching or some bullshit.
            // curr_frame = curr_frame.next_frame ?? curr_frame

            if (curr_frame.next_frame) {
                curr_frame = curr_frame.next_frame
                curr_frame.next_frame = undefined;
            }
            // dbg(curr_frame.stk.list)
        }
    } catch (error) {
        console.error(
            error instanceof TypeErr ? `type error: ${error.message}` : error,
        );
    }
    // I do kinda love how it is possible to debug the language quasi-within the language.
    fvup("?", curr_frame)(curr_frame);
}

// This si the strongest candidate for "I probably fucked something up in the process of adding bri/ann". But this is the old body of `interp`
// But I split it out so that `check` can re-enter it.
// Evaluates a stream of tokens in a frame with some amount of remaining fuel to do so.
// I should probably just make `fuel` a global variable...
// Oh btw, one might ask: "is fuel so that the program always terminats to make sure that everything isn't turing complete?" and the answer is... "kinda?"
// It's moreso just so that when I'm running this with hot-reloading and I accidentally enter an infinite looop, I don't need to kill the hot-reloader. Cause that kinda sucks
function run(toks, curr_frame, fuel) {
    let prog = [...toks];
    while (prog.length) {
        fuel--;
        if (!fuel) {
            throw new Error("ran out of fuel lol");
        }
        // dbg(prog)
        let instr = prog.shift();
        // dbg("instr", instr)
        // dbg(instr)
        let op = fvup(instr, curr_frame);
        if (type(op) !== "Function") {
            dbg("what `fvup` found wasn't a function. It was: ", op);
        }
        op(curr_frame);
        // take on any new instructions that the prior instruction gave us.
        // prog = prog.concat(lexer(curr_frame.new_instrs))
        // curr_frame.new_instrs = "";
        // prog = prog.concat(curr_frame.new_instrs)
        // dbg("curr_frame.new_instrs", curr_frame.new_instrs)
        // dbg("new_instrs", curr_frame.new_instrs)
        //
        // Fucky transfer of the instructions from the current frame.
        prog = [...curr_frame.new_instrs, ...prog];
        // (a fresh array, not `.length = 0`: new_instrs may be a type's own body)
        curr_frame.new_instrs = [];
        // And perhaps go somewhere new. The program structure cannot be assumed to be a stack. Though of course that is most common. BUt if we wanted to, this would allow us to fairly easily setup stack swiching or some bullshit.
        // curr_frame = curr_frame.next_frame ?? curr_frame

        if (curr_frame.next_frame) {
            curr_frame = curr_frame.next_frame;
            curr_frame.next_frame = undefined;
        }
        // dbg(curr_frame.stk.list)
    }
}

const samples = {
    loop: `
    (1 log more @):more
    more @
    `,

    fact: `
    (:x
     x 2 > :gte
     x 1 - :x-1
     ((1 *)) (fact) gte
     cond
     @ :comp

     x
     x-1
     comp
     @
     *
    ):fact
    6 fact @
    log
    `,
    // def test():
    // rec_map = cond(lambda: {
    //     [f, []]: [],
    //     [f, [x, *xs]]: [f(x), *loop(f, xs)]
    // })
    // x = rec_map(lambda x: x + 10, range(8))
    // print(x)
    map: `
        (:f
         :xs
         xs
         uncons:x:xs
         x f @

         xs
         f
         (drop drop)
         map
         xs length 0 >
         cond
         @
        ):map

        (2 3 4)
        (1 +)
        map @
    `,
};

// pipe(
//     samples.map,
//     lexer,
//     interp
// )

const typed = {
    // Quick example
    simple: `
    (1 +) number number -> (inc) def
    (2 >) number number -> (bad) def
    5 inc @ log
    `,
    // fact branches on its input, which would be passed as a symbolic, so it can't be checked statically; its
    // annotations are still enforced when it runs
    fact: `
    (:x
     x 2 > :gte
     x 1 - :x-1
     ((1 *)) (fact) gte cond
     @ :comp
     x x-1 comp @ *
    ) number number -> (fact) def
    6 fact @ log
    `,
    // linearity by taking away drop and copy
    linear: `
    number linear :Handle
    (use) Handle number -> (close) def
    (drop 0) Handle number -> (forget) def
    7 Handle ann :h
    h close @ log
    h close @ log
    `,
    hybrid: `
    (uncons swap drop) any number -> (first) def
    (5 6) first @ log
    (hello 6) first @ log
    `,
};

for (const [name, src] of Object.entries(samples)) {
    dbg(`\n====== ${name} ======`);
    pipe(src, lexer, interp);
}

{
    const flag_index = Deno.args.findIndex(
        (ele) => ele === "-f" || ele === "--file",
    );
    if (flag_index != -1 && Deno.args.length > flag_index + 1) {
        const path = Deno.args.at(flag_index + 1);
        // dbg(path);
        const loaded_path = Deno.readTextFileSync(path);
        pipe(loaded_path, lexer, interp);
    }
}
