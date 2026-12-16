<script setup lang="ts">
import { computed, ref } from "vue";
import type { inspectNative } from "../../../packages/adapters/src/bizzdesign.js";
const props = defineProps<{
  inventory: ReturnType<typeof inspectNative>;
  diagramId?: string;
}>();
const selected = ref(
  props.inventory.occurrences.find(
    (o) => o.rect && o.attributes.mm_concept !== "Canvas",
  )?.diagramId ?? props.inventory.diagrams[0].id,
);
const preview = computed(() => {
  const entries = props.inventory.occurrences.filter(
    (o) => o.diagramId === (props.diagramId ?? selected.value),
  );
  const nodes = entries
    .flatMap((o) => {
      if (!o.rect || o.attributes.mm_concept === "Canvas") return [];
      const { x, y, w, h } = o.rect;
      const fill = o.colors?.find((c) => !c.name);
      return [
        {
          id: o.id,
          name: o.name || o.attributes.mm_concept,
          x: +x,
          y: +y,
          w: +w,
          h: +h,
          fill: fill
            ? "rgb(" + [+fill.mm_r, +fill.mm_g, +fill.mm_b].join(",") + ")"
            : "#e6eef4",
        },
      ];
    })
    .filter(
      (n) => [n.x, n.y, n.w, n.h].every(Number.isFinite) && n.w > 0 && n.h > 0,
    );
  const centers = new Map(
    nodes.map((n) => [n.id, [n.x + n.w / 2, n.y + n.h / 2].join(",")]),
  );
  const lines = entries.flatMap((o) => {
    const a = centers.get(o.attributes.mm_from),
      b = centers.get(o.attributes.mm_to);
    return a && b
      ? [
          {
            id: o.id,
            points: [
              a,
              ...(o.points ?? []).map((p) => [+p.mm_x, +p.mm_y].join(",")),
              b,
            ].join(" "),
          },
        ]
      : [];
  });
  const bounds = nodes.reduce(
    (b, n) => [
      Math.min(b[0], n.x),
      Math.min(b[1], n.y),
      Math.max(b[2], n.x + n.w),
      Math.max(b[3], n.y + n.h),
    ],
    [Infinity, Infinity, -Infinity, -Infinity],
  );
  const [x, y, right, bottom] = bounds;
  return {
    nodes,
    lines,
    box: [x - 20, y - 20, right - x + 40, bottom - y + 40].join(" "),
  };
});
</script>
<template>
  <label v-if="!diagramId"
    >Diagram<select v-model="selected">
      <option v-for="d in inventory.diagrams" :key="d.id" :value="d.id">
        {{ d.name || "Diagram" }} · {{ d.id }}
      </option>
    </select></label
  >
  <svg
    v-if="preview.nodes.length && preview.nodes.length < 3000"
    :viewBox="preview.box"
    aria-label="Approximate diagram layout"
    role="img"
  >
    <polyline
      v-for="l in preview.lines"
      :key="l.id"
      :points="l.points"
      fill="none"
      stroke="#64748b"
      vector-effect="non-scaling-stroke"
    />
    <g v-for="n in preview.nodes" :key="n.id">
      <title>{{ n.name }} · {{ n.id }}</title>
      <rect
        :x="n.x"
        :y="n.y"
        :width="n.w"
        :height="n.h"
        :fill="n.fill"
        stroke="#536477"
        vector-effect="non-scaling-stroke"
      />
      <text
        :x="n.x + n.w / 2"
        :y="n.y + n.h / 2"
        text-anchor="middle"
        dominant-baseline="middle"
        :font-size="
          Math.min(n.h / 4, (n.w * 1.5) / Math.max(1, n.name?.length || 1))
        "
        fill="#172836"
      >
        {{ n.name }}
      </text>
    </g>
  </svg>
  <p v-if="!diagramId">
    {{ preview.nodes.length }} shapes · {{ preview.lines.length }} connectors.
    Layout is approximate. Nested positions, symbols and styling may differ.
    Empty or very large diagrams have no preview.
  </p>
</template>
<style scoped>
svg {
  background: white;
  border: 1px solid var(--border);
  width: 100%;
  height: 36dvh;
  margin-top: 8px;
}
select {
  max-width: 100%;
}
</style>
