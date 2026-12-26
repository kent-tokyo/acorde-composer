------------------------------ MODULE Replace ------------------------------
(* Undo and redo across a replacement of the whole score (arranging, the
   accordion edition): EngineSession in engine/src/session.rs, over acorde's
   CommandStack.

   A score has a value, and two different moments can have the same value (a
   tie toggled on and off).  `line` is what the user did, with the position
   undo and redo have reached in it; the engine has to show that position.

   With ByDepth or ForgetDropped FALSE, TLC must find a counterexample:
     ByDepth        redo repeats a replacement at the history depth it was
                    undone at, not at any score with the same value
     ForgetDropped  once the engine drops old edits, undo stops there instead
                    of jumping to the score before the replacement             *)
EXTENDS Naturals, Sequences

CONSTANTS ByDepth, ForgetDropped

VARIABLES cur,        \* the engine in use
          replaced,   \* engines from before each replacement
          undone,     \* replacements undone, with where they were
          line, pos, last

vars == <<cur, replaced, undone, line, pos, last>>

Values == {0, 1}
MaxDepth == 2
MaxLine == 5

\* An engine: the value, the values before each edit, those undone, and which
\* replacement it began with.
Engine(v, g) == [val |-> v, hist |-> <<>>, fut |-> <<>>, gen |-> g]

Front(s) == SubSeq(s, 1, Len(s) - 1)
Last(s) == s[Len(s)]
Mark(e) == IF ByDepth THEN Len(e.hist) ELSE e.val

Init ==
    /\ cur = Engine(0, 0) /\ replaced = <<>> /\ undone = <<>>
    /\ line = << <<0, 0>> >> /\ pos = 1 /\ last = 0

Do(entry) == line' = Append(SubSeq(line, 1, pos), entry) /\ pos' = pos + 1

\* An edit that changes the value: a toggle.
Edit ==
    /\ pos < MaxLine
    /\ LET v == 1 - cur.val
           h == Append(cur.hist, cur.val)
           drop == Len(h) > MaxDepth
       IN /\ cur' = [cur EXCEPT !.val = v, !.fut = <<>>,
                                !.hist = IF drop THEN Tail(h) ELSE h]
          /\ replaced' = IF drop /\ ForgetDropped THEN <<>> ELSE replaced
          /\ Do(<<v, cur.gen>>)
    /\ undone' = <<>> /\ UNCHANGED last

Replace ==
    /\ pos < MaxLine /\ last < 2
    /\ \E v \in Values :
          /\ cur' = Engine(v, last + 1)
          /\ Do(<<v, last + 1>>)
    /\ replaced' = Append(replaced, cur)
    /\ undone' = <<>> /\ last' = last + 1

Undo ==
    \/ /\ cur.hist = <<>> /\ replaced # <<>>
       /\ cur' = Last(replaced) /\ replaced' = Front(replaced)
       /\ undone' = Append(undone, [engine |-> cur, mark |-> Mark(Last(replaced))])
       /\ pos' = pos - 1 /\ UNCHANGED <<line, last>>
    \/ /\ cur.hist # <<>>
       /\ cur' = [cur EXCEPT !.val = Last(cur.hist), !.hist = Front(cur.hist),
                             !.fut = Append(cur.fut, cur.val)]
       /\ pos' = pos - 1 /\ UNCHANGED <<replaced, undone, line, last>>

Redo ==
    IF undone # <<>> /\ Last(undone).mark = Mark(cur)
    THEN /\ cur' = Last(undone).engine /\ undone' = Front(undone)
         /\ replaced' = Append(replaced, cur)
         /\ pos' = pos + 1 /\ UNCHANGED <<line, last>>
    ELSE /\ cur.fut # <<>>
         /\ cur' = [cur EXCEPT !.val = Last(cur.fut), !.fut = Front(cur.fut),
                               !.hist = Append(cur.hist, cur.val)]
         /\ pos' = pos + 1 /\ UNCHANGED <<replaced, undone, line, last>>

Next == Edit \/ Replace \/ Undo \/ Redo

Spec == Init /\ [][Next]_vars

----------------------------------------------------------------------------
\* Undo and redo lead back through what the user did, one step at a time.
ShowsTheStep == pos \in 1..Len(line) /\ <<cur.val, cur.gen>> = line[pos]
=============================================================================
