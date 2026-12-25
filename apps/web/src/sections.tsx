import type { RouteObject } from "react-router";
import { AgentPage } from "@/agents/agent-page";
import { AgentsIndex, AgentsPage } from "@/agents/agents-page";
import { CompanionPage } from "@/agents/companion-page";
import { BoardPage } from "@/boards/board-page";
import { BoardsPage } from "@/boards/boards-page";
import { ChatNew, ChatPage, ChatThread } from "@/chat/chat-page";
import { FactoryListPage } from "@/factory/factory-list-page";
import { FactoryPage } from "@/factory/factory-page";
import { InboxPage, PermissionHistoryPage } from "@/permissions/inbox-page";
import { ProjectPage } from "@/projects/project-page";
import { ProjectsPage } from "@/projects/projects-page";
import { RunDetail, RunsIndex, RunsPage } from "@/runs/runs-page";
import { WorkflowsPage } from "@/workflows/workflows-page";

export const sections = [
	{ path: "projects", label: "Projects" },
	{ path: "agents", label: "Agents" },
	{ path: "workflows", label: "Workflows" },
	{ path: "playbooks", label: "Playbooks" },
	{ path: "boards", label: "Boards" },
	{ path: "factory", label: "Factory" },
	{ path: "runs", label: "Runs" },
	{ path: "chat", label: "Chat" },
	{ path: "inbox", label: "Inbox" },
] as const;

type SectionPath = (typeof sections)[number]["path"];

const sectionPages: Partial<Record<SectionPath, RouteObject[]>> = {
	projects: [
		{ index: true, element: <ProjectsPage /> },
		{ path: ":projectId", element: <ProjectPage /> },
	],
	agents: [
		{
			element: <AgentsPage />,
			children: [
				{ index: true, element: <AgentsIndex /> },
				{ path: "companion", element: <CompanionPage /> },
				{ path: "new", element: <AgentPage /> },
				{ path: ":agentId", element: <AgentPage /> },
			],
		},
	],
	workflows: [{ index: true, element: <WorkflowsPage /> }],
	boards: [
		{ index: true, element: <BoardsPage /> },
		{ path: ":boardId", element: <BoardPage /> },
		{ path: ":boardId/tasks/:taskId", element: <BoardPage /> },
	],
	factory: [
		{ index: true, element: <FactoryListPage /> },
		{ path: ":factoryId", element: <FactoryPage /> },
		{ path: ":factoryId/tasks/:taskId", element: <FactoryPage /> },
		{ path: ":factoryId/settings", element: <FactoryPage settings /> },
		{ path: ":factoryId/overview", element: <FactoryPage overview /> },
	],
	runs: [
		{
			element: <RunsPage />,
			children: [
				{ index: true, element: <RunsIndex /> },
				{ path: ":runId", element: <RunDetail /> },
			],
		},
	],
	inbox: [
		{ index: true, element: <InboxPage /> },
		{ path: "history", element: <PermissionHistoryPage /> },
	],
	chat: [
		{
			element: <ChatPage />,
			children: [
				{ index: true, element: <ChatNew /> },
				{ path: ":chatId", element: <ChatThread /> },
			],
		},
	],
};

export const sectionRoutes: RouteObject[] = sections.map(({ path, label }) => ({
	path,
	children: sectionPages[path] ?? [
		{
			index: true,
			element: <h1 className="font-heading text-2xl font-semibold">{label}</h1>,
		},
	],
}));
