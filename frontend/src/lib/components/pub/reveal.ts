// Animación de entrada suave al aparecer en pantalla (adjunto {@attach reveal}). Con "reducir
// movimiento" el CSS la anula y el elemento se ve desde el principio.
export function reveal(node: HTMLElement) {
	node.classList.add('rv');
	if (!('IntersectionObserver' in window)) {
		node.classList.add('shown');
		return;
	}
	const io = new IntersectionObserver(
		(entries) => {
			for (const e of entries) {
				if (e.isIntersecting) {
					e.target.classList.add('shown');
					io.unobserve(e.target);
				}
			}
		},
		{ rootMargin: '0px 0px -8% 0px' }
	);
	io.observe(node);
	return () => io.disconnect();
}
