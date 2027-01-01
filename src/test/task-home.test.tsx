import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecentTasks, TaskControls } from "@/components/kernel/TaskHome";
import type { Settings } from "@/lib/kernel/types";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe("Aside-inspired task home", () => {
  it("shows actual stored task titles, prioritizes active work and opens selected tasks", () => {
    const onSelect = vi.fn(), onSearch = vi.fn();
    render(<RecentTasks tasks={[
      {id:"a",title:"Old task",createdAt:1,updatedAt:1},
      {id:"b",title:"New task",createdAt:2,updatedAt:3,pinned:true}
    ]} runningId="a" onSelect={onSelect} onSearch={onSearch} />);
    expect(screen.getAllByRole("button", {name:/Open task:/})[0]).toHaveAccessibleName("Open task: Old task");
    expect(screen.getByText("Working")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Open task: New task"}));
    expect(onSelect).toHaveBeenCalledWith("b");
    fireEvent.click(screen.getByRole("button",{name:"Find a task"}));
    expect(onSearch).toHaveBeenCalledOnce();
  });
  it("does not display invented tasks", () => {
    render(<RecentTasks tasks={[]} onSelect={vi.fn()} onSearch={vi.fn()} />);
    expect(screen.queryAllByRole("button",{name:/Open task:/})).toHaveLength(0);
    expect(screen.getByText(/Your tasks will appear/)).toBeInTheDocument();
  });
  it("shows chat connection without desktop permissions in a browser", () => {
    const settings: Settings={id:"settings",onboarded:false,provider:"opensource",baseUrl:"/api/opensource",model:"openai-fast"};
    const onModel=vi.fn();
    render(<TaskControls settings={settings} computerEnabled={false} onModel={onModel} onPermissions={vi.fn()}/>);
    expect(screen.getByText("Free online chat")).toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Review permissions"})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Chat connection"}));
    expect(onModel).toHaveBeenCalledOnce();
  });
  it("shows real model and scoped control state without offering full access", () => {
    vi.stubGlobal("kernel",{computer:{}});
    const settings: Settings={id:"settings",onboarded:true,provider:"demo",baseUrl:"",model:""};
    const onModel=vi.fn(),onPermissions=vi.fn();
    const {rerender}=render(<TaskControls settings={settings} computerEnabled={false} onModel={onModel} onPermissions={onPermissions}/>);
    expect(screen.getByText("Demo mode")).toBeInTheDocument();
    expect(screen.getByText("Ask first · PC off")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Review permissions"}));
    fireEvent.click(screen.getByRole("button",{name:"Chat connection"}));
    expect(onPermissions).toHaveBeenCalledOnce();
    expect(onModel).toHaveBeenCalledOnce();
    rerender(<TaskControls settings={{...settings,provider:"ollama",model:"local-model"}} computerEnabled={true} onModel={onModel} onPermissions={onPermissions}/>);
    expect(screen.getByText("Local endpoint · local-model")).toBeInTheDocument();
    expect(screen.getByText("Ask first · PC on")).toBeInTheDocument();
    expect(screen.queryByText("Full access")).not.toBeInTheDocument();
  });
});
