import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { DbFailureNotice } from "./DbFailureNotice";
import { clearDbFailure, failIfDesktop, type DbOperation } from "../db/failure";

beforeEach(() => {
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  clearDbFailure();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const fail = (operation: DbOperation) =>
  act(() => {
    expect(() => failIfDesktop(new Error("locked"), operation)).toThrow();
  });

it("leitura: avisa e 'Tentar de novo' recarrega a tela e some com o aviso", () => {
  const onReload = vi.fn();
  render(<DbFailureNotice onReload={onReload} />);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();

  fail("read");
  expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível ler");
  fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
  expect(onReload).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("escrita: avisa sem oferecer recarregar, que descartaria o texto digitado", () => {
  render(<DbFailureNotice onReload={vi.fn()} />);
  fail("write");
  expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível salvar");
  expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Fechar aviso" }));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});
