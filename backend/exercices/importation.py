"""Enregistre les exercices lus dans un paquet (format 4), à l'import d'une version."""
from .models import Exercice


def enregistrer_exercices(etape, exercices_lus):
    Exercice.objects.bulk_create([
        Exercice(
            version=etape.version, etape=etape, cle=x.cle, ordre=i, titre=x.titre, enonce=x.enonce, niveau=x.niveau,
            savoir_faire=x.savoir_faire, source=x.source, figure=x.figure, type=x.reponse["type"], reponse=x.reponse,
            indices=x.indices, correction=x.correction,
        )
        for i, x in enumerate(exercices_lus, 1)
    ])
