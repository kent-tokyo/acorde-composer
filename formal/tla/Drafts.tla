------------------------------ MODULE Drafts ------------------------------
(* The drafts that several tabs keep in one store: src/draft-store.js, and
   the recovery offer (offerRecovery in src/app/documents.js).

   With KeepLatest or SkipLive FALSE, TLC must find a counterexample:
     KeepLatest  pruning never drops the only draft of a tab
     SkipLive    recovery offers no drafts of tabs that are still open        *)
EXTENDS Naturals, Sequences

CONSTANTS KeepLatest, SkipLive

VARIABLES drafts,   \* oldest first: the tab each generation belongs to
          unsaved,  \* tabs with work that is not in a file
          open      \* tabs that are running

vars == <<drafts, unsaved, open>>

Tabs == {"a", "b", "c"}
Max == 3            \* generations kept (10 in the code)

Init == drafts = <<>> /\ unsaved = {} /\ open = Tabs

Count(s, t) == Len(SelectSeq(s, LAMBDA x : x = t))

Without(s, i) == SubSeq(s, 1, i - 1) \o SubSeq(s, i + 1, Len(s))

\* The oldest generation of a tab that keeps more than one, else the oldest.
Victim(s) ==
    IF KeepLatest /\ \E i \in 1..Len(s) : Count(s, s[i]) > 1
    THEN CHOOSE i \in 1..Len(s) :
            Count(s, s[i]) > 1 /\ \A j \in 1..(i - 1) : Count(s, s[j]) <= 1
    ELSE 1

Prune(s) == IF Len(s) > Max THEN Without(s, Victim(s)) ELSE s

\* Within a generation a save replaces the tab's latest draft, otherwise it adds one.
Save(t) ==
    /\ t \in open /\ unsaved' = unsaved \cup {t}
    /\ \/ drafts' = Prune(Append(drafts, t))
       \/ Count(drafts, t) > 0 /\ UNCHANGED drafts
    /\ UNCHANGED open

SaveToFile(t) ==
    /\ t \in open /\ t \in unsaved
    /\ unsaved' = unsaved \ {t}
    /\ drafts' = SelectSeq(drafts, LAMBDA x : x # t)
    /\ UNCHANGED open

\* The tab is closed or crashes; its drafts are for another tab to recover.
Close(t) == t \in open /\ open' = open \ {t} /\ UNCHANGED <<drafts, unsaved>>

\* Tab t answers "discard" to what recovery offered: the user gives up the
\* offered tabs' work, and no other.
Discard(t) ==
    /\ t \in open
    /\ LET offered(x) == x # t /\ (SkipLive => x \notin open)
       IN /\ drafts' = SelectSeq(drafts, LAMBDA x : ~offered(x))
          /\ unsaved' = {x \in unsaved : x = t \/ x \in open}
    /\ UNCHANGED open

Next == \E t \in Tabs : Save(t) \/ SaveToFile(t) \/ Close(t) \/ Discard(t)

Spec == Init /\ [][Next]_vars

----------------------------------------------------------------------------
UnsavedHasDraft == \A t \in unsaved : Count(drafts, t) > 0

Bounded == Len(drafts) <= Max
=============================================================================
