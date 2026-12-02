package com.homebank.dto;

/**
 * Demande d'annulation d'une restauration (voir ServiceSauvegarde#restaurerFichier).
 *
 * @param fichier nom du fichier « avant restauration » à relire dans le dossier
 *                de sauvegarde (voir ResultatRestaurationDTO#sauvegardeAvant)
 */
public record DemandeAnnulationRestaurationDTO(String fichier) {
}
