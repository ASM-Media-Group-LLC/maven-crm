// Imágenes del correo: se cargan solas con gente conocida (Alvaro, 01/12/2026).
import { describe, expect, it, beforeEach } from "vitest";
import { confiableSinConsultar, direccionDe, dominioDe } from "@/lib/correo/remitenteConfiable";

describe("quién es gente conocida sin preguntarle a la base", () => {
  beforeEach(() => localStorage.clear());
  it("saca la dirección de «Nombre <correo>»", () => {
    expect(direccionDe("Grace Gelves <Grace.Gelves@Unlok.me>")).toBe("grace.gelves@unlok.me");
    expect(direccionDe("mailto:a@b.co")).toBe("a@b.co");
    expect(dominioDe("a@maven-ai.me")).toBe("maven-ai.me");
  });
  it("mi mismo dominio sí; uno ajeno no", () => {
    expect(confiableSinConsultar("Maria <maria@maven-ai.me>", "alvaro@maven-ai.me")).toBe(true);
    expect(confiableSinConsultar("x <x@otro.com>", "alvaro@maven-ai.me")).toBe(false);
  });
  it("«Siempre de este remitente» se recuerda", () => {
    localStorage.setItem("maven.correo.imagenesSiempre", JSON.stringify(["x@otro.com"]));
    expect(confiableSinConsultar("X <x@otro.com>", "alvaro@maven-ai.me")).toBe(true);
  });
});
