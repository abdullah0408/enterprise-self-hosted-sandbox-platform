export const templates = {
  python: {
    image: "python:3.12-slim",
    workdir: "/workspace"
  },
  node: {
    image: "node:22-slim",
    workdir: "/workspace"
  },
  ubuntu: {
    image: "ubuntu:24.04",
    workdir: "/workspace"
  }
};

export function getTemplate(name = "python") {
  const template = templates[name];

  if (!template) {
    const supported = Object.keys(templates).join(", ");
    throw new Error(`Unknown template "${name}". Supported templates: ${supported}`);
  }

  return template;
}
