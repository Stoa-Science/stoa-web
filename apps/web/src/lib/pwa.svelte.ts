// apps/web/src/lib/pwa.svelte.ts
interface BeforeInstallPromptEvent extends Event {
	readonly platforms: ReadonlyArray<string>;
	readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
	prompt(): Promise<void>;
}

interface StandaloneNavigator extends Navigator {
	standalone?: boolean;
}

function isStandaloneMode(): boolean {
	if (typeof window === 'undefined') return false;
	const nav = navigator as StandaloneNavigator;
	return nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

class PwaStore {
	online = $state(typeof navigator !== 'undefined' ? navigator.onLine : true);
	canInstall = $state(false);
	updateAvailable = $state(false);
	installing = $state(false);

	#registration: ServiceWorkerRegistration | null = null;
	#promptEvent: BeforeInstallPromptEvent | null = null;
	#userRequestedUpdate = false;
	#reloadedForUpdate = false;

	start(): () => void {
		if (typeof window === 'undefined') return () => {};

		this.online = navigator.onLine;

		const handleOnline = () => {
			this.online = true;
		};
		const handleOffline = () => {
			this.online = false;
		};
		const handleBeforeInstall = (event: Event) => {
			if (isStandaloneMode()) return;
			event.preventDefault();
			this.#promptEvent = event as BeforeInstallPromptEvent;
			this.canInstall = true;
		};
		const handleInstalled = () => {
			this.#promptEvent = null;
			this.canInstall = false;
			this.installing = false;
		};

		window.addEventListener('online', handleOnline);
		window.addEventListener('offline', handleOffline);
		window.addEventListener('beforeinstallprompt', handleBeforeInstall);
		window.addEventListener('appinstalled', handleInstalled);

		const stopWatching = this.#watchServiceWorker();

		return () => {
			window.removeEventListener('online', handleOnline);
			window.removeEventListener('offline', handleOffline);
			window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
			window.removeEventListener('appinstalled', handleInstalled);
			stopWatching();
		};
	}

	async install(): Promise<void> {
		const promptEvent = this.#promptEvent;
		if (!promptEvent || this.installing) return;

		this.installing = true;
		try {
			await promptEvent.prompt();
			await promptEvent.userChoice;
		} finally {
			this.#promptEvent = null;
			this.canInstall = false;
			this.installing = false;
		}
	}

	applyUpdate(): void {
		const waiting = this.#registration?.waiting;
		if (!waiting) return;
		this.#userRequestedUpdate = true;
		this.updateAvailable = false;
		waiting.postMessage({ type: 'SKIP_WAITING' });
	}

	#watchServiceWorker(): () => void {
		if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
			return () => {};
		}

		let cancelled = false;
		const cleanups: Array<() => void> = [];

		const watchWorker = (worker: ServiceWorker | null) => {
			if (!worker) return;
			const onStateChange = () => {
				if (worker.state === 'installed' && navigator.serviceWorker.controller != null) {
					this.updateAvailable = true;
				}
			};
			worker.addEventListener('statechange', onStateChange);
			cleanups.push(() => worker.removeEventListener('statechange', onStateChange));
		};

		const attach = (registration: ServiceWorkerRegistration) => {
			if (cancelled || this.#registration === registration) return;
			this.#registration = registration;

			if (registration.waiting) {
				this.updateAvailable = true;
			}
			watchWorker(registration.installing);

			const onUpdateFound = () => {
				watchWorker(registration.installing);
			};
			registration.addEventListener('updatefound', onUpdateFound);
			cleanups.push(() => registration.removeEventListener('updatefound', onUpdateFound));
		};

		void navigator.serviceWorker
			.getRegistration()
			.then((registration) => {
				if (registration) attach(registration);
			})
			.catch(() => undefined);

		void navigator.serviceWorker.ready
			.then((registration) => attach(registration))
			.catch(() => undefined);

		const onControllerChange = () => {
			if (this.#userRequestedUpdate && !this.#reloadedForUpdate) {
				this.#reloadedForUpdate = true;
				window.location.reload();
			}
		};
		navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
		cleanups.push(() =>
			navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange)
		);

		return () => {
			cancelled = true;
			for (const cleanup of cleanups) cleanup();
		};
	}
}

export const pwa = new PwaStore();
