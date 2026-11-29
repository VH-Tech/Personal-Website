export interface Project {
	title: string;
	year: string;
	description: string;
	/** Link to a write-up on this site. */
	post?: string;
	/** External site for the project. */
	url?: string;
}

// Newest first.
export const projects: Project[] = [
	{
		title: 'Syncubator',
		year: '2023',
		description:
			'A portable neonatal incubator for places without access to neonatal care, built from a design practicum at IIT Mandi. I co-founded it and have since left.',
		post: '/blog/syncubator/',
		url: 'https://syncubator.in',
	},
];
