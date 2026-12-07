package com.homebank.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.lang.NonNull;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.ViewControllerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;

import java.io.IOException;
import java.nio.file.Path;

/**
 * Interface compilée (frontend/dist) servie par le serveur lui-même, sur la
 * même origine que l'API : utilisé par l'application de bureau (voir
 * desktop/), qui n'a ainsi ni serveur Vite ni Node à lancer. Inactif sans
 * homebank.interface.dossier (développement : le serveur Vite sert
 * l'interface et relaie /api).
 * <p>
 * Les routes du frontend (vue-router en mode historique : /transactions,
 * /payees…) n'existent pas comme fichiers : elles reçoivent index.html, qui
 * affiche la bonne page. Un fichier absent (nom avec une extension) ou une
 * adresse /api inconnue restent des 404.
 * <p>
 * Enregistré avant la configuration de Spring Boot, qui n'ajoute alors pas sa
 * propre gestion de /** (elle passe son tour si l'adresse est déjà prise).
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class InterfaceCompilee implements WebMvcConfigurer {

    static final String PAGE_APPLICATION = "index.html";

    private final String dossier;

    public InterfaceCompilee(@Value("${homebank.interface.dossier:}") String dossier) {
        this.dossier = dossier;
    }

    @Override
    public void addResourceHandlers(@NonNull ResourceHandlerRegistry registry) {
        if (dossier.isBlank()) return;
        registry.addResourceHandler("/**")
                .addResourceLocations(Path.of(dossier).toUri().toString())
                // Revalidation à chaque chargement (réponse 304 sans contenu si
                // rien n'a changé) : une nouvelle version de l'interface est
                // prise dès son installation.
                .setCacheControl(CacheControl.noCache())
                .resourceChain(true)
                .addResolver(new ResolveurPageApplication());
    }

    /**
     * Racine « / » (tableau de bord) : le gestionnaire de fichiers écarte un
     * chemin vide avant même d'interroger le résolveur ci-dessous.
     */
    @Override
    public void addViewControllers(@NonNull ViewControllerRegistry registry) {
        if (dossier.isBlank()) return;
        registry.addViewController("/").setViewName("forward:/" + PAGE_APPLICATION);
    }

    /** Fichier demandé s'il existe, sinon la page de l'application pour une route du frontend. */
    static class ResolveurPageApplication extends PathResourceResolver {

        @Override
        protected Resource getResource(@NonNull String chemin, @NonNull Resource emplacement) throws IOException {
            Resource fichier = super.getResource(chemin, emplacement);
            if (fichier != null || !estRouteDuFrontend(chemin)) return fichier;
            return super.getResource(PAGE_APPLICATION, emplacement);
        }
    }

    /** Route de vue-router : ni l'API, ni un fichier (dernier segment sans extension). */
    static boolean estRouteDuFrontend(String chemin) {
        if (chemin.equals("api") || chemin.startsWith("api/")) return false;
        String dernierSegment = chemin.substring(chemin.lastIndexOf('/') + 1);
        return !dernierSegment.contains(".");
    }
}
