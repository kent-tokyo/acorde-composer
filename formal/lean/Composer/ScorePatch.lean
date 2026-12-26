/-!
An edit answered with only the measures it changed.

Mirrors `measure_patch` (`engine/src/patch.rs`), which sends the new measures
from `start` to `stop`, and `applyScorePatch` (`src/engine/engine-client.js`),
which puts them into the measures the editor already has.
-/

namespace Composer

/-- `Array.prototype.splice(start, inserted.length, ...inserted)`. -/
def splice (old inserted : List α) (start : Nat) : List α :=
  old.take start ++ inserted ++ old.drop (start + inserted.length)

/-- If the edit changed nothing outside `start ..< stop` and kept the number of
measures, putting the sent measures in gives the engine's new measures. -/
theorem splice_patch (old new : List α) (start stop : Nat)
    (le : start ≤ stop) (bound : stop ≤ new.length)
    (before : old.take start = new.take start) (after : old.drop stop = new.drop stop) :
    splice old ((new.drop start).take (stop - start)) start = new := by
  have len : ((new.drop start).take (stop - start)).length = stop - start := by
    rw [List.length_take, List.length_drop]; omega
  unfold splice
  rw [len, show start + (stop - start) = stop by omega, before, after]
  conv => rhs; rw [← List.take_append_drop stop new]
  congr 1
  conv => rhs; rw [show stop = start + (stop - start) by omega, List.take_add]

end Composer
