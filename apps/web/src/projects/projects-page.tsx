import { Button } from "@primepaw/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { projectQueries } from "@/lib/queries";
import { FormError } from "@/projects/form-error";
import { NewProjectDialog } from "@/projects/new-project-dialog";
import { repoKey } from "@/projects/repos";

export function ProjectsPage() {
	const projects = useQuery(projectQueries.list());
	const [creating, setCreating] = useState(false);
	return (
		<div className="flex max-w-2xl flex-col gap-6">
			<div className="flex items-center justify-between">
				<h1 className="font-heading text-2xl font-semibold">Projects</h1>
				<Button onClick={() => setCreating(true)}>New project</Button>
			</div>
			{creating && <NewProjectDialog onClose={() => setCreating(false)} />}
			<FormError error={projects.error} />
			{projects.data?.length === 0 && (
				<p className="text-muted-foreground">No projects yet.</p>
			)}
			<ul aria-label="Projects" className="flex flex-col gap-2">
				{projects.data?.map((project) => (
					<li key={project.id} className="rounded-lg border p-3">
						<Link to={project.id} className="font-medium hover:underline">
							{project.name}
						</Link>
						<p className="text-sm text-muted-foreground">
							{project.repos.map(repoKey).join(", ")}
						</p>
					</li>
				))}
			</ul>
		</div>
	);
}
