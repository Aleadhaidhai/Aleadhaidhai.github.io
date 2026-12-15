#pragma once

#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/HUD.h"
#include "GameFramework/Pawn.h"
#include "Dom/JsonObject.h"
#include "Walk.generated.h"

class UProceduralMeshComponent;
class UDirectionalLightComponent;
class UMaterialInterface;

UCLASS()
class AWalkMode : public AGameModeBase
{
    GENERATED_BODY()
public:
    AWalkMode();
    virtual void InitGame(const FString& MapName, const FString& Options, FString& ErrorMessage) override;
};

UCLASS()
class AWalkPawn : public APawn
{
    GENERATED_BODY()
public:
    AWalkPawn();
    virtual void BeginPlay() override;
    virtual void Tick(float DeltaSeconds) override;
    FString Notice;
    FString Status;
    FString Destination;
    bool bFatal = false;
private:
    UPROPERTY() TObjectPtr<UProceduralMeshComponent> Geometry;
    UPROPERTY() TObjectPtr<UDirectionalLightComponent> Sun;
    UPROPERTY() TObjectPtr<UMaterialInterface> Master;
    TArray<TSharedPtr<FJsonValue>> Tour;
    TSharedPtr<FJsonObject> Campus;
    FVector2D Position;
    float Yaw = 0, Pitch = 6, MessageSeconds = 0;
    int32 SceneIndex = 0, TargetIndex = 0, Stamps = 0;
    bool bEvening = false;
    void SwitchTo(int32 Index);
    void GoToSpot();
    void UpdateCamera();
    void UpdateSun();
    bool IsOpen(double X, double Z) const;
    void Fail(const FString& Problem);
};

UCLASS()
class AWalkHUD : public AHUD
{
    GENERATED_BODY()
public:
    virtual void DrawHUD() override;
};
