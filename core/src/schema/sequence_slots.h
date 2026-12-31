#pragma once

#include "xmlvisualeditor/schema/schema_types.h"

#include <algorithm>
#include <cstddef>
#include <string>
#include <unordered_map>
#include <unordered_set>

namespace xve {

/**
 * Computes deterministic ordering slots for a non-repeating `<xs:sequence>`
 * content model (`model_type == "sequence"` and `max_occurs == 1`).
 *
 * - Supports sequences that contain nested `<xs:choice>` groups and nested
 *   `<xs:sequence>` branches (such as `RegularGridComplexType` and
 *   `GridCornersComplexType`).
 * - Members of any repeating choice group (`max_occurs != 1`) share the same
 *   minimum slot index so they may interleave freely without false positives
 *   while still enforcing strict order relative to elements before and after
 *   that choice.
 * - Returns an empty map if the sequence contains wildcards (`*`) or ambiguous
 *   duplicate element names.
 */
inline auto ComputeSequenceSlots(const ContentModelInfo& model) -> std::unordered_map<std::string, size_t> {
    std::unordered_map<std::string, size_t> slots;
    if (model.model_type != "sequence" || model.max_occurs != 1 || model.elements.size() < 2) {
        return slots;
    }

    for (size_t idx = 0; idx < model.elements.size(); ++idx) {
        const auto& name = model.elements[idx].name;
        if (name == "*" || !slots.emplace(name, idx).second) {
            return {};
        }
    }

    // Collapse members of repeating choice groups (max_occurs != 1) onto a shared slot.
    for (size_t gi = 0; gi < model.choice_groups.size(); ++gi) {
        if (gi >= model.choice_groups_occurrences.size()) {
            continue;
        }
        const int choice_max = model.choice_groups_occurrences[gi].second;
        if (choice_max == 1) {
            continue;
        }

        std::unordered_set<std::string> group_names;
        for (const auto& member : model.choice_groups[gi]) {
            group_names.insert(member);
            for (const auto& sg : model.sequence_groups) {
                if (sg.choice_path == member) {
                    for (const auto& se : sg.elements) {
                        group_names.insert(se.name);
                    }
                }
            }
        }

        size_t min_slot = model.elements.size();
        for (const auto& name : group_names) {
            auto it = slots.find(name);
            if (it != slots.end()) {
                min_slot = std::min(min_slot, it->second);
            }
        }
        if (min_slot < model.elements.size()) {
            for (const auto& name : group_names) {
                auto it = slots.find(name);
                if (it != slots.end()) {
                    it->second = min_slot;
                }
            }
        }
    }

    return slots;
}

}  // namespace xve
