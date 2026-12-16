import { convertToExcalidrawElements } from "../lib/excalidrawAdapter";

export interface BuiltInShapeKit {
  id: string;
  name: string;
  category: string;
  description: string;
  shapes: {
    id: string;
    label: string;
    createElements: (offsetX: number, offsetY: number) => ReturnType<typeof convertToExcalidrawElements>;
  }[];
}

export const BUILT_IN_SHAPE_KITS: BuiltInShapeKit[] = [
  {
    id: "system-arch",
    name: "System Architecture",
    category: "Engineering",
    description: "Services, gateways, queues, caches, and databases for backend diagrams.",
    shapes: [
      {
        id: "api-gateway",
        label: "API Gateway",
        createElements: (x, y) =>
          convertToExcalidrawElements([
            {
              type: "rectangle",
              x,
              y,
              width: 170,
              height: 76,
              strokeColor: "#6965db",
              backgroundColor: "#e7e6fb",
              fillStyle: "hachure",
              roundness: { type: 3 },
              label: { text: "API Gateway\nHTTPS / Auth", fontSize: 16 },
            },
          ]),
      },
      {
        id: "microservice",
        label: "Microservice",
        createElements: (x, y) =>
          convertToExcalidrawElements([
            {
              type: "rectangle",
              x,
              y,
              width: 160,
              height: 74,
              strokeColor: "#1971c2",
              backgroundColor: "#d0ebff",
              fillStyle: "solid",
              roundness: { type: 3 },
              label: { text: "Service Worker", fontSize: 16 },
            },
          ]),
      },
      {
        id: "database",
        label: "Primary Database",
        createElements: (x, y) =>
          convertToExcalidrawElements([
            {
              type: "ellipse",
              x,
              y,
              width: 140,
              height: 82,
              strokeColor: "#2f9e44",
              backgroundColor: "#d3f9d8",
              fillStyle: "hachure",
              label: { text: "Database\nPrimary", fontSize: 16 },
            },
          ]),
      },
      {
        id: "queue",
        label: "Event Queue",
        createElements: (x, y) =>
          convertToExcalidrawElements([
            {
              type: "rectangle",
              x,
              y,
              width: 180,
              height: 58,
              strokeColor: "#e8590c",
              backgroundColor: "#ffe8cc",
              fillStyle: "cross-hatch",
              roundness: { type: 2 },
              label: { text: "Event Bus / Queue", fontSize: 15 },
            },
          ]),
      },
      {
        id: "cache",
        label: "Redis Cache",
        createElements: (x, y) =>
          convertToExcalidrawElements([
            {
              type: "diamond",
              x,
              y,
              width: 140,
              height: 92,
              strokeColor: "#c92a2a",
              backgroundColor: "#ffe3e3",
              fillStyle: "hachure",
              label: { text: "In-Memory\nCache", fontSize: 15 },
            },
          ]),
      },
    ],
  },
  {
    id: "ui-wireframes",
    name: "UI Wireframe Kit",
    category: "Product",
    description: "Browser frames, mobile shells, cards, buttons, and form inputs.",
    shapes: [
      {
        id: "browser-window",
        label: "Browser Frame",
        createElements: (x, y) =>
          convertToExcalidrawElements([
            {
              type: "rectangle",
              x,
              y,
              width: 380,
              height: 240,
              strokeColor: "#1e1e1e",
              backgroundColor: "transparent",
              roundness: { type: 3 },
            },
            {
              type: "line",
              x,
              y: y + 36,
              points: [
                [0, 0],
                [380, 0],
              ],
              strokeColor: "#1e1e1e",
            },
            {
              type: "text",
              x: x + 16,
              y: y + 10,
              text: "app.example.com",
              fontSize: 14,
              strokeColor: "#6b7280",
            },
          ]),
      },
      {
        id: "mobile-shell",
        label: "Mobile Screen",
        createElements: (x, y) =>
          convertToExcalidrawElements([
            {
              type: "rectangle",
              x,
              y,
              width: 190,
              height: 340,
              strokeColor: "#1e1e1e",
              backgroundColor: "transparent",
              roundness: { type: 3 },
            },
            {
              type: "rectangle",
              x: x + 65,
              y: y + 10,
              width: 60,
              height: 8,
              strokeColor: "#6b7280",
              backgroundColor: "#e5e7eb",
              fillStyle: "solid",
              roundness: { type: 3 },
            },
          ]),
      },
      {
        id: "primary-btn",
        label: "Primary CTA Button",
        createElements: (x, y) =>
          convertToExcalidrawElements([
            {
              type: "rectangle",
              x,
              y,
              width: 148,
              height: 44,
              strokeColor: "#6965db",
              backgroundColor: "#6965db",
              fillStyle: "solid",
              roundness: { type: 3 },
              label: { text: "Get Started", fontSize: 16, strokeColor: "#ffffff" },
            },
          ]),
      },
      {
        id: "input-field",
        label: "Form Input",
        createElements: (x, y) =>
          convertToExcalidrawElements([
            {
              type: "rectangle",
              x,
              y,
              width: 240,
              height: 42,
              strokeColor: "#495057",
              backgroundColor: "#f8f9fa",
              fillStyle: "solid",
              roundness: { type: 3 },
              label: { text: "Enter email address...", fontSize: 14, strokeColor: "#868e96" },
            },
          ]),
      },
    ],
  },
  {
    id: "sticky-retro",
    name: "Sticky Notes & Planning",
    category: "Workshop",
    description: "Hand-drawn sticky notes, decision diamonds, and slide frames.",
    shapes: [
      {
        id: "sticky-yellow",
        label: "Yellow Sticky",
        createElements: (x, y) =>
          convertToExcalidrawElements([
            {
              type: "rectangle",
              x,
              y,
              width: 160,
              height: 160,
              strokeColor: "#e67700",
              backgroundColor: "#fff3bf",
              fillStyle: "solid",
              roughness: 1,
              label: { text: "Key idea...", fontSize: 18 },
            },
          ]),
      },
      {
        id: "sticky-mint",
        label: "Mint Sticky",
        createElements: (x, y) =>
          convertToExcalidrawElements([
            {
              type: "rectangle",
              x,
              y,
              width: 160,
              height: 160,
              strokeColor: "#0ca678",
              backgroundColor: "#c3fae8",
              fillStyle: "solid",
              roughness: 1,
              label: { text: "What worked", fontSize: 18 },
            },
          ]),
      },
      {
        id: "sticky-lavender",
        label: "Lavender Sticky",
        createElements: (x, y) =>
          convertToExcalidrawElements([
            {
              type: "rectangle",
              x,
              y,
              width: 160,
              height: 160,
              strokeColor: "#6965db",
              backgroundColor: "#e7e6fb",
              fillStyle: "solid",
              roughness: 1,
              label: { text: "Action item", fontSize: 18 },
            },
          ]),
      },
      {
        id: "slide-frame",
        label: "16:9 Slide Frame",
        createElements: (x, y) =>
          convertToExcalidrawElements([
            {
              type: "frame",
              x,
              y,
              width: 800,
              height: 450,
              name: "New Slide",
              children: [],
            },
          ]),
      },
    ],
  },
];
