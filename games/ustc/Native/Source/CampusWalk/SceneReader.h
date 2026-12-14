#pragma once
#include "CoreMinimal.h"

class UProceduralMeshComponent;
class UMaterialInterface;

// Accept only the packed, untransformed triangle streams produced by art/build.py.
bool ReadWalkScene(const FString& File, UProceduralMeshComponent* Geometry, UMaterialInterface* Master);
