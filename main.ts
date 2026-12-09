//usr/bin/env deno --watch-hmr --allow-all --no-check main.ts "$@" "$0"
const dbg = console.log;
const pipe = (x, ...fns) => fns.reduce((v, f) => f(v), x);
const uuid = () => crypto.randomUUID().slice(0, 8)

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

    let type_str = type(str)
    if (type_str !== "string") throw new Error(`
        the string is not a string.
        type(str): ${type_str}
        regex: ${regex}
        JSON.stringify(str): ${JSON.stringify(str)}
    `)
    return regex.test(str);
}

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

// The `.up` and `.dn` might be pointless tbh. But I changed `pop` so it actually fucking tells me when there is an issue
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
            throw new Error("It's not like JS would tell if you if you popped from a list and it didn't have any elements, so I will be the one to do so")
        }
        return out
    }
}

// Hilariously, we don't even need a parser. `(` and `)` are themselves functions which cause us to go up and downward.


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
                    }
                }
                if (nam === ")") {
                    return (f) => {
                        // Reset the frame back to the parent
                        // dbg(parnet)
                        f.next_frame = parnet;
                        parnet.stk.push(f.stk)
                    };
                }
                return (f) => {
                    // dbg("default. just a token:", nam)
                    // f.stk.push(`tok_${nam}`);
                    f.stk.push(nam);
                }
            }
        }),
        new_instrs: [],
    };
    // frame.next_frame = frame;
    // parnet.childs.push(frame);
    return frame;
}



function Cell() {
    return {
        // Holds the value and because this is a reference, if it is changed one place, it will be changed in another
        v: undefined,
        // potentially makes debugging easier? Since I can look at and correlate shit. 
        uuid: uuid(),
    };
}

function binop_nan_error(a, b) {
    if (type(a) !== "number" || type(b) !== "number") {
        throw new Error(`not a number :p
            type(a): ${type(a)}
            type(b): ${type(b)}
            a: ${a}
            b: ${b}
        `)
    }
}

// At the top level frame, we bridge to the outside world
const bridge = {
    // childs: [],
    // stk: [],
    stk: new Nested(),
    env: new (class extends Map {
        get(nam) {
            // If this is an array or something it just goes on the stack. I feel like I will regret this shortly.
            if (type(nam) !== "string") {
                // console.warn("this is pushing something that isn't a string. Did you actually intend this?")
                return (f) => f.stk.push(nam)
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
                    let val = f.stk.pop()
                    let var_nam = nam.slice(1)
                    f.env.set(var_nam,
                        (g) => {
                            // dbg(var_nam, val, beep)
                            // lmaoooo if I didn't clone this, it uses the same instructions multiple times. So I basically accidentally made linear control flow lol
                            g.stk.push(structuredClone(val))
                            // If we wanted to enforce linearity here, we would just do 
                            // f.env.delete(var_nam)
                        }
                    )

                };
            }
        
            // Sorry El. Much as I do like doing this in Python, I really don't like variables becoming string literals.
            // return super.get(nam) ?? nam;
            return super.get(nam);
        }
    })(
        Object.entries({
            "@": (f) => {
                // dbg(f.stk.list)
                let proc = f.stk.pop()
                // dbg(proc)
                if (type(proc.list) !== "Array") throw new Error ("You presumably tried to evaluate something that isn't a procedure")
                // f.new_instrs = proc.list;
                f.new_instrs = proc.list;
            },
            "cond": (f) => {
                let a = f.stk.pop()
                let b = f.stk.pop()
                let c = f.stk.pop()
                f.stk.push(a ? b : c)
            },
            "log": (f) => {
                console.log(f.stk.pop())
            },
            "?": (f) => {
                // dbg({
                //     stk: f.stk.list,
                //     env: f.env
                // })
                dbg(f.stk.list)
            },
            "+": (f) => {
                // Strong contender for dumbest thing I've ever written.
                let a = f.stk.pop() 
                let b = f.stk.pop()
                // Evil and fucked up polymorphism.
                // Technically this is multiple dispatch.
                let polymorphic = fvup(
                    `${type(a)}.${type(b)}.+`,
                    f
                )
                f.stk.push(a)
                f.stk.push(b)
                polymorphic(f)
            },
            "number.number.+": (f) => {
                let a = f.stk.pop() 
                let b = f.stk.pop()
                f.stk.push(a + b)
            },
            // Very much dealing with the symptom rather than the cause here. But nonetheless.
            "number.string.+": (f) => {
                let a = f.stk.pop() 
                let b = f.stk.pop()
                f.stk.push(Number(a) + b)
            },
            "*": (f) => {
                let a = f.stk.pop() 
                let b = f.stk.pop()
                binop_nan_error(a,b)
                f.stk.push(b * a)
            },
            "-": (f) => {
                let a = f.stk.pop() 
                let b = f.stk.pop()
                binop_nan_error(a,b)
                f.stk.push(b - a)             
            },
            "<": (f) => {
                let a = f.stk.pop() 
                let b = f.stk.pop()
                binop_nan_error(a,b)
                f.stk.push(b < a)                
            },
            ">": (f) => {
                let a = f.stk.pop() 
                let b = f.stk.pop()
                binop_nan_error(a,b)
                f.stk.push(b > a)                
            },

            "copy": (f) => {
                let x = f.stk.pop()
                f.stk.push(x)
                f.stk.push(x)
            },
            "drop": (f) => {
                f.stk.pop()
            },
            "swap": (f) => {
                let a = f.stk.pop()
                let b = f.stk.pop()
                f.stk.push(a)
                f.stk.push(b)
            },
            "(": (f) => {
                // f.stk.up()
                // We pass in `f` here so it knows its way back
                f.next_frame = syntactic_frame(f);
            },
            // Hilariously, we don't need to balance parens b/c the bridge never sees the end-paren. Only the syntacic frame does. If the bridge does see this, then that means that the parens aren't balanced
            // ")": (f) => {
            //     f.stk.dn()
            // },
            "cell": (f) => {
                f.stk.push(Cell())
            },
            "cell.put": (f) => {
                let a = f.stk.pop()
                let b = f.stk.pop()
                b.v = a
                f.stk.push(b)
            },
            "cons": (f) => {
                let a = f.stk.pop()
                let b = f.stk.pop()
                b.push(a)
                f.stk.push(b)
            },
            "uncons": (f) => {
                let it = f.stk.pop()
                let [x, ...xs] = it.list

                let n = new Nested()
                // perishes and dies
                xs.forEach(x => n.push(x))
                // dbg("it", it)
                // dbg("x", x)
                // dbg("xs", xs)
                f.stk.push(n)
                f.stk.push(x)
            },
            "length": (f) => {
                f.stk.push(f.stk.pop().list.length)
            }
        }),
    ),
    new_instrs: [],
} satisfies Frame;
// bridge.next_frame = bridge;

// TODO: both stack and env
// Free variable upward penetration. (fvup)
function fvup(exp, starting_frame) {
    let cursor = starting_frame;
    while (true) {
        if (cursor === undefined) throw new Error(`somehow cursor is undefined. This indicates that something else wrong happend. By the way, the {starting_frame === undefined} is ${starting_frame === undefined}`)
        if (cursor.env === undefined) throw new Error("So, cursor isn't undefined, but `cursor.env` is. You probably fucked up its construction?")
        let v = cursor.env.get(exp);
        if (v) {
            return v
        } else {
            cursor = cursor.parnet;
            if (cursor === undefined) {
                throw new Error(`
The bridge does not have a parnet. Presumably you were digging through the flesh of frames and found no appropriate host. Ah vvell. I'm sure you'll find something to infest later.
Seems like you were looking for ${exp}
                    `,
                );
            }
        }
    }
}


function interp(toks) {
    // recursion would actually kinda suck here b/c we couldn't as easily look upward with that. So instead we explicitly handle the frames here I think

    
    // One might assume that we recursively descend into the procedures and evalute them, but one would be incorrect to think that. For the same reason that defining a function with a body is quite a seperate thing from running it.

    
    // I'm hacking the main frame type-shit
    // It is in fact the "main" frame. Because it is the "frame" for "main"
    // nvm calling it "curr_frame" is clearer
    let curr_frame = alloc_frame(bridge);
    let prog = [...toks];
    // This is also nice because it means that when something breaks, I don't leave the hot-reloading loop.
    let fuel = 1000;

    // for (const instr of prog) {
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
            curr_frame.new_instrs.length = 0;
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
        console.error(error)
    }
    dbg("fuel remaining (if it is 0, that is probably bad.):", fuel)
    fvup("?", curr_frame)(curr_frame)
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
    `
};

pipe(
    samples.map,
    lexer,
    interp
)
