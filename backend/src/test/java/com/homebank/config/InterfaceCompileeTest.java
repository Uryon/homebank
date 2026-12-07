package com.homebank.config;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;

/** Interface compilée servie par le serveur (application de bureau) : fichiers, routes du frontend, 404. */
class InterfaceCompileeTest {

    @TempDir
    Path dossier;

    @Test
    void routesDuFrontend_ouApiOuFichier() {
        assertThat(InterfaceCompilee.estRouteDuFrontend("")).isTrue();
        assertThat(InterfaceCompilee.estRouteDuFrontend("transactions")).isTrue();
        assertThat(InterfaceCompilee.estRouteDuFrontend("transactions/doublons")).isTrue();
        assertThat(InterfaceCompilee.estRouteDuFrontend("api")).isFalse();
        assertThat(InterfaceCompilee.estRouteDuFrontend("api/inconnu")).isFalse();
        assertThat(InterfaceCompilee.estRouteDuFrontend("assets/index-abc.js")).isFalse();
        assertThat(InterfaceCompilee.estRouteDuFrontend("favicon.ico")).isFalse();
    }

    @Test
    void resolveur_fichierExistant_routeDuFrontend_etFichierAbsent() throws IOException {
        Files.writeString(dossier.resolve("index.html"), "<title>HomeBank</title>");
        Files.createDirectories(dossier.resolve("assets"));
        Files.writeString(dossier.resolve("assets/app.js"), "console.log(1)");
        Resource emplacement = new FileSystemResource(dossier.toString() + "/");
        TestableResolveur resolveur = new TestableResolveur();

        assertThat(resolveur.lire("assets/app.js", emplacement).getFilename()).isEqualTo("app.js");
        assertThat(resolveur.lire("transactions/doublons", emplacement).getFilename()).isEqualTo("index.html");
        assertThat(resolveur.lire("", emplacement).getFilename()).isEqualTo("index.html");
        assertThat(resolveur.lire("assets/absent.js", emplacement)).isNull();
        assertThat(resolveur.lire("api/inconnu", emplacement)).isNull();
    }

    /** Accès au getResource protégé du résolveur. */
    private static class TestableResolveur extends InterfaceCompilee.ResolveurPageApplication {
        Resource lire(String chemin, Resource emplacement) throws IOException {
            return getResource(chemin, emplacement);
        }
    }
}
