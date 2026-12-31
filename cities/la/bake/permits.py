"""What a permit is for, read from its description. The agencies' own fields are not enough: where a house and a second home go
up on one lot, the county files both as a second home, and a floor area is given only in the text, next to those of the
garage and the porch. What the text does not settle is left to the field, or left unsaid."""
import difflib, re

HOUSE = r"SFRS?|SFDS?|SDF|SRF|SFT|S\.F\.[RD]\.?|SINGLE[- ]?\s*FAM\w*(?!\s+(?:ADU|ACCESSORY))|(?:ONE|1)[- ]FAMILY|RESIDENCE|BUNGALOW|SB[- ]?9(?!\s+DUPLEX)|(?<!GUEST )(?<!CLUB)(?<!POOL )(?<!BATH )(?<!GREEN)HOUSE|(?<!SECOND )HOMES?|(?<!ACCESSORY )(?<!TWO[- ]FAMILY )DWELLING(?!\s*UNIT)"
HOMES = r'(?<!ADU )DUPLEX(?!\s+ADU)|TRIPLEX|FOURPLEX|APARTMENTS?|MULTI[- ]?FAMILY|TWO[- ]FAMILY|TOWN ?HO(?:ME|USE)S?|(?<!SB )(?<!SB-)(?<!SB)\b\d+[- ]UNITS?|NEW UNIT #?\d|(?:TWO|THREE|FOUR|FIVE|SIX) (?:RESIDENTIAL )?UNITS'
SECOND = r"J?ADUS?|A\.D\.U|(?:JUNIOR )?ACCESSORY DWELLING(?: UNITS?)?|GUEST ?HOUSE|SECOND (?:HOME|UNIT)|2ND UNIT|ACCESSORY LIVING QUARTERS?"
SHED = r'GARAGES?|CAR ?PORTS?|SHED|STORAGE|WORKSHOP|POOL HOUSE|CABANA|RECREATION ROOM|(?:POOL )?BATH ?HOUSE|GAZEBO|BARN|STUDIO'
WORDS = [(0, 'Homes', re.compile(rf'\b(?:{HOMES})')), (0, 'House', re.compile(rf'\b(?:{HOUSE})\b')), (1, 'Second home on the lot', re.compile(rf'\b(?:{SECOND})\b')), (2, 'Garage or other small building', re.compile(rf'\b(?:{SHED})\b'))]
# a house that is only mentioned: the one that stands already, stood before, or has a permit of its own
ASIDE = re.compile(r"(?:EXISTING|\(E\)|\bE\)|EXIST\.?|PREVIOUS(?:LY)?|PRE-?EXISTING|ORIGINAL|DESTROYED|DEMOLISHED|BURNED|DAMAGED|FORMER|FROM|\bTO|TO THE|TO AN?|FOR|FOR THE|BEHIND|SERVING|ACCESSORY TO|SEPARATE(?: PERMIT FOR)?|REAR OF|SIDE OF|UNDER|WITHIN)\s+(?:\(?[EN]\)?\s+)?(?:THE\s+|AN?\s+|NEW\s+|\(N\)\s+|MAIN\s+)?(?:[\d,.]+\s*(?:SF|SQ\.?\s*/?\s*FT\.?|S\.F\.?)\s*)?$")
# but the one that is being put back is what the permit is for
BACK = re.compile(r"(?:RE-?\s?B\w*LD\w*|REPLAC\w+|RE-?CONSTRUCT\w*|RELOCAT\w+)\s+(?:OF\s+)?(?:(?:AN?|THE|LEGALLY|LEGAL)\s+){0,3}(?:EXISTING|EXIST\.?|ORIGINAL|MAIN|PRIMARY|DESTROYED|BURNED|DAMAGED|PREVIOUS|\(E\))[^.;()]{0,45}$")
# nor is it when what is put back is the garage of it
ITS = re.compile(r"(?:GARAGED?|CAR ?PORT|SHED|CABANA|POOL HOUSE|WORKSHOP)\s+(?:FOR|SERVING|TO)\s+(?:(?:AN?|THE|NEW|REBUILT|EXISTING|MAIN|\([EN]\))\s+){0,3}(?:SINGLE[- ]+FAMILY\s+)?$")
INADU = re.compile(r"\bADU\b(?![^.;]*\b(?:AND|WITH|W/)\b)[^.;]{0,45}$")
IS_ADU = re.compile(r'(?:SF[RD]S?|SB[- ]?9)\s+(?:DETACHED\s+)?(?:J?ADU|A\.D\.U)\b')   # "792 SF SFR ADU DETACHED" is one building
PART = re.compile(r'\((?:[^()]*?(?:\bON BLD|BLD[A-Z]{2,}\d|RFS\d|UNC-|CRE[BC]\d|SEPARATE|PERMIT)[^()]*)\)')
# work on a building that stands, which some cities list beside the rebuilding
REPAIR = re.compile(r'REPLACE EXISTING WINDOWS|REMOVE DAMAGED AREA|NONCONFORMING DECK|(?:BEDROOM|BATHROOM|LAUNDRY)(?! AND)[^.]{0,30}ADDITION|\bREPAIR\b|PARTIAL DEMO')
# what is no building: a garden wall, a pool, a deck. It does not say that a home is going up, unless the text has more, as where a
# change to the plans of a house adds a deck to it
YARD = re.compile(r'RETAIN|\bFENCE|\bPOOL\b|\bSPA\b|\bBBQ|\bDECK\b|\bPATIO|\bPERG[OA]LA|\bTRELLIS|\bVAULT'); MORE = re.compile(r'\bBED|\bBATH|ROOM|RETAIL|BUILDING|DWELLING|SCHOOL|CHURCH|PARKING|\bREST\w+NT|\bGYM|\bSUPP|REVIS|REMODEL|WINDOW|FRAMING|DEMOLISHED|(?<!TRELLIS )ADDITION|\bROOF|\bPOOL (?:EQ|PUMP|ENCLOS)')
AREA = re.compile(r'(?<![\d,.$])(\d{1,2},\d{3}|\d{3,5})(?:\.\d+)?\s*-?\s*(?:SF\b|S\.\s?F\.?|SQ\.?\s*/?\s*F(?:EE)?T\.?|SQUARE[- ]F(?:OO|EE)T|SQFT|Q/FT|SFD\b|SFR\b)')
# nor is the name of the zone a lot lies in, "R-1-7,500 (Single-Family Residence) Zone"
NOT = re.compile(r'\bNO WORK (?:ON|TO|IN)\b[^.;]*|\([^()]*\) ZON(?:E|ING)\b')
clean = lambda t: NOT.sub(' ', PART.sub(' ', re.sub(r'\s+', ' ', (t or '').upper())))

def named(t):
    """Every building the text says is being built: (where, rank, kind)."""
    out = []
    for r, k, w in WORDS:
        for m in w.finditer(t):
            b4 = t[:m.start()]
            if r == 0 and (IS_ADU.match(t[m.start():]) or ITS.search(b4) or ASIDE.search(b4) and not BACK.search(b4) or INADU.search(b4) or re.match(r'\s*REBUILD\s*[-:]\s*[\d,]+ SF (?:DETACHED )?GARAGE', t[m.end():]) or re.match(r'\s+(?:UNDER|BY|ON|PER)\s+(?:\w+\s+)?SEPARATE', t[m.end():])): continue
            if not any(a <= m.start() < b for a, b, *_ in out): out.append((m.start(), m.end(), r, k))
    return sorted(out)

def yard(text): t = clean(text); return bool(YARD.search(t)) and not MORE.search(t) and not named(t)

def built(text, field):
    """(rank, kind) of the main thing the permit is for: 0 a house or another main building, 1 a second home, 2 a small building; None
    where it is no building at all. "field" is what the agency's own field says, used where the text names nothing."""
    t = clean(text); n = named(t)
    if yard(text): return None
    if field and field[1] == 'Building': return field                         # shops, churches and the like: the field is right
    if not n and re.search(r'\bPOOL (?:EQ|PUMP|ENCLOS)', t): return 2, 'Other small building'
    if not n or min(r for *_, r, _ in n) == 2 and field and field[0] < 2 and not re.search(r'GARAGE|CAR ?PORT|POOL HOUSE|CABANA|GAZEBO|BATH ?HOUSE|\bSHED|\bBARN', t): return field
    r = min(r for *_, r, _ in n)
    if r == 2 and field and field[0] == 0 and re.search(r'(?:(?<!DE)ATTACHED|\bBASEMENT)\s+(?:NEW\s+)?(?:\w+[- ]CAR\s+)?GARAGE', t) and not re.search(r'DETT?ACHED', t): return field   # what a garage is attached to
    if r == 1 and field and field[0] == 0 and 'BEDROOM' in t[:next(a for a, _, q, _ in n if q == 1)]: return field   # "3 BEDROOM MODULAR ... AND ADU"
    k = next(k for *_, q, k in n if q == r); return r, k

ITEM = re.compile(r'(?:^|(?<=[\s.;:)\]]))\(?\d\s*[.)]\s*(?=[A-Z(\[])')
def part(text, kind):
    """Of a text that numbers the buildings of a project, "1. NEW 2-STORY SFR ... 2. DETACHED GARAGE", the item about this kind of
    building; None where there is no such item."""
    t = clean(text); at = [m.start() for m in ITEM.finditer(t)] + [len(t)]
    return next((x for x in (t[a:b] for a, b in zip(at, at[1:])) if (n := named(x)) and n[0][3] == kind and not any(r < n[0][2] for *_, r, _ in n)), None)

def bare(t): return re.sub(r'\[[^\]]*\]|[^A-Z0-9]+', ' ', clean(t)).strip()

def split(text, field, n, taken=()):
    """What each of n permits is for that repeat one text under one type, in the order they were filed. Where the types do tell such
    permits apart, the first is the house in 109 of 113 projects. None where the text does not name a house and another building, or
    names several houses. "taken" are the ranks that permits with the same text have by their type."""
    t = clean(text); ks = []
    for a, _, r, k in named(t):
        if k == 'Homes' or re.search(r'\bSB[- ]?9|(?<!DWELLING )\bUNITS?\b', t): return None
        if r and re.search(r'\bATTACHED\b[^.;,]{0,40}$', t[:a]): continue               # it is part of the house
        if r not in [x for x, _ in ks]: ks.append((r, k))
    home = next((k for k in ks if k[0] == 0), None); rest = [k for k in ks if k[0] and k[0] not in taken] or [k for k in ks if k[0]]
    if not home or not rest: return None
    if field[0]: rest = [field] if field[0] in [x for x, _ in ks] else [*rest, field]     # its type, unless the text names only something else
    out = [home, *rest] if ks[0][0] != 1 else [rest[0], home, *rest[1:]]                 # a text that begins with the second home was filed for it
    return (out + [rest[-1]] * n)[:n]

def shared(text, field, others):
    """Whether the text is that of a whole project, which every permit of it repeats: then it does not say which of the buildings this
    one is for, and the agency's field does. 2 where another permit has the same words, 1 where nearly the same. "others" are the
    (text, field) of the lot's other permits."""
    if not field: return 0
    t = bare(text)
    for u, f in others:
        if not f or f[0] == field[0] or not t: continue
        if bare(u) == t: return 2
        # or nearly the same, where it names what the field says; not one house of several, "UNIT 2 OF 6"
        if f[0] == 0 < field[0] and any(r == field[0] for *_, r, _ in named(clean(text))) and not re.search(r'\bSB[- ]?9|\bUNITS?\b', t) and difflib.SequenceMatcher(None, bare(u)[:400], t[:400], autojunk=False).ratio() > .8: return 1
    return 0

def size(text, kind):
    """The same as area, of a text that names several buildings: only a figure that stands right beside the building, "DETACHED 440 SF 2
    CAR GARAGE" or "ADU (537 SF)", and only where there is one."""
    t = clean(text); NEXT = r'\s*(?:(?:NEW|DETACHED|DETT?ATCHED|ATTACHED|ACCESSORY|FREESTANDING|(?:ONE|TWO|THREE|SINGLE|DOUBLE|\d)[- ]+(?:STORY|CARS?))\s+)*'; got = set()
    for a, b, _, k in named(t):
        if k != kind or 'Garage' in kind and not re.match('GARAGE|CAR', t[a:b]) and re.search('GARAGE|CAR ?PORT', t): continue
        if re.search(r'(?:ORIGINAL|EXISTING|\(E\)|PREVIOUS|FORMER|DESTROYED|DAMAGED)\s+(?:DETACHED\s+|ATTACHED\s+)?$', t[:a]): continue
        if re.match(r'\s*[-:=]?\s*\d{3}\b(?!\s*(?:SF|S\.|SQ))', t[b:]): return None        # a figure without its unit
        for m in AREA.finditer(t):
            if m.end() <= a and re.fullmatch(NEXT, t[m.end():a] + ' ') and not re.search(rf'(?:{SHED}|{SECOND}|{HOUSE})\s*[-:=(,]?\s*$', t[:m.start()]): got.add(int(m[1].replace(',', '')))
            if m.start() >= b and re.fullmatch(r'S?\s*(?:[-:=(,]|AT|OF)?\s*', t[b:m.start()]): got.add(int(m[1].replace(',', '')))
    v = got.pop() if len(got) == 1 else 0; return v if 100 <= v <= 5000 else None

def area(text, kind):
    """The floor area in sq ft given for that kind of building, or None where the text does not say plainly which area is whose."""
    t = clean(text); n = [(a, b, k) for a, b, _, k in named(t)]; got = [(m.start(), m.end(), int(m[1].replace(',', ''))) for m in AREA.finditer(t)]
    ok = lambda v: 250 <= v <= 20000 if kind in ('House', 'Homes') else 100 <= v <= 5000
    past = lambda a: re.search(r"(?:ORIGINAL|EXISTING|\(E\)|PRIOR|PREVIOUS|WAS)[^\d.;]{0,28}$", t[:a])
    got = [g for g in got if not past(g[0])]; OUTSIDE = r'\s*(?:SF|S\.F\.?|SQ\.?\s*/?\s*F(?:EE)?T\.?)?\s*(?:\w+\s+){0,2}(?:BALCON|PATIO|DECK|PORCH|TRELLIS|GARAGE|TERRACE|CARPORT)'
    if kind == 'House':                                                       # "SFR AT 1,530 SQ/FT WITH ADDITION OF 200, TOTAL AT 1,730"
        for m in re.finditer(r'TOTAL\s*(SFR|SFD|HOUSE|RESIDENCE)?[^\d.;]{0,8}(\d{1,2},\d{3}|\d{3,5})', t):
            v = int(m[2].replace(',', ''))
            if (m[1] or 'ADDITION' in t[:m.start()] and 'GARAGE' not in t[max(0, m.start() - 40):m.start()]) and not re.match(OUTSIDE, t[m.end():]) and ok(v): return v
    for a, b, v in got:                                                       # "NEW 3,294 SF 2-STORY SFR"
        nx = next((x for x in n if x[0] >= a), None)
        if nx and nx[2] == kind and nx[0] - b < 60 and not AREA.search(t[b:nx[0]]) and not re.search(r'ADDITION|PORCH|PATIO|LOT|GARAGE|\(\s*(?:ORIG|EXIST|PREV)|AND ALSO', t[b:nx[0]]): return v if ok(v) else None
    for a, b, v in got:                                                       # "SFR AT 2,052 SQ/FT"
        pv = next((x for x in reversed(n) if x[1] <= a), None)
        if pv and pv[2] == kind and not re.match(r'\s*(?:(?:(?:DE|AT)TACHED|\w+[- ]CAR)\s+)*(?:GARAGE|CAR ?PORT)(?! *(?:AREA)? *[-:=]? *\d)', t[b:]) and a - pv[1] < 45 and not AREA.search(t[pv[1]:a]) and not re.search(r'ADDITION|PORCH|PATIO|LOT|GARAGE|WITH|W/|AND', t[pv[1]:a]): return v if ok(v) else None
    if kind in ('House', 'Homes') and not any(k.startswith('Second') for *_, k in n):   # "1391 SF (3 BEDROOMS"
        for a, b, v in got:
            if re.match(r'\s*\(\s*\d\s*BE?D', t[b:]) and ok(v): return v
    return None
